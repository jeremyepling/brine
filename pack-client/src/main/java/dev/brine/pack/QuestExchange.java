package dev.brine.pack;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonElement;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** No networking, credentials or voice data in the profile exchange. */
final class QuestExchange {
    static final String PACK = "riverside", WORLD = "Riverside";
    private static final Gson JSON = new GsonBuilder().serializeNulls().create();

    record Quest(String ftbId, String taskId, String completion) {}
    record Site(int id, String name, String dimension, List<Integer> waypointXYZ) {
        boolean valid() {
            if (id < 1 || id > 999999 || name == null || name.isBlank() || name.length() > 96 ||
                name.chars().anyMatch(c -> Character.isISOControl(c) || c == '\u00a7') ||
                !"minecraft:overworld".equals(dimension) || waypointXYZ == null || waypointXYZ.size() != 3 ||
                waypointXYZ.stream().anyMatch(n -> n == null)) return false;
            int y = waypointXYZ.get(1);
            return y >= -64 && y <= 319 && Math.abs((long) waypointXYZ.get(0)) <= 29999984 &&
                Math.abs((long) waypointXYZ.get(2)) <= 29999984;
        }
    }
    private static int integer(JsonElement n) {
        if (n == null || !n.isJsonPrimitive() || !n.getAsJsonPrimitive().isNumber())
            throw new NumberFormatException();
        return n.getAsBigDecimal().intValueExact();
    }

    private record Campaign(int schemaVersion, String pack, List<Quest> quests, List<JsonElement> buildings) {}
    record State(String pack, String world, String session, String player, String viewed, List<String> pinned,
                 List<String> completed, List<String> started, List<String> unclaimed) {}
    record Request(String session, String world, String pack, String action, String id, String nonce) {
        boolean applied(State state) {
            return switch (action) {
                case "complete" -> state.completed.contains(id);
                case "pin" -> state.pinned.contains(id);
                case "unpin" -> !state.pinned.contains(id);
                default -> false;
            };
        }
    }
    record Ack(String nonce, boolean ok, String error) {}
    interface Send {
        void submit(Quest quest, String action) throws ReflectiveOperationException;
    }

    final Map<Integer, Site> sites;
    final Map<String, Quest> quests = new LinkedHashMap<>();
    private final Path dir, inbox;
    private final String session;
    private final Map<String, Ack> results = new HashMap<>();
    private long sent, lastPublished;
    private State last;
    private Request pending;

    QuestExchange(Path root, Path campaign, String session) throws IOException {
        this.session = session;
        dir = root.resolve("brine/quests");
        inbox = dir.resolve("request.json");
        if (!Files.isRegularFile(campaign, NOFOLLOW_LINKS) || Files.size(campaign) > 8_388_608)
            throw new IOException("Invalid campaign file");
        Campaign data = JSON.fromJson(Files.readString(campaign), Campaign.class);
        if (data == null || data.schemaVersion != 1 || !PACK.equals(data.pack) ||
                data.quests == null || data.quests.isEmpty() || data.quests.size() > 4096)
            throw new IOException("Invalid campaign metadata");
        for (Quest q : data.quests) {
            if (!q.ftbId.matches("[A-F0-9]{16}") || !q.taskId.matches("[A-F0-9]{16}") ||
                    !List.of("checkmark", "advancement").contains(q.completion) ||
                    quests.putIfAbsent(q.ftbId, q) != null)
                throw new IOException("Invalid quest identity");
        }
        // Publish an immutable destination table for this session. A duplicate
        // ID is ambiguous even when only one of its rows has a usable waypoint.
        var destinations = new HashMap<Integer, Site>();
        var seen = new java.util.HashSet<Integer>();
        if (data.buildings != null) for (JsonElement row : data.buildings) {
            if (row == null || !row.isJsonObject()) continue;
            try {
                var fields = row.getAsJsonObject();
                int id = integer(fields.get("id"));
                if (!seen.add(id)) {
                    destinations.remove(id);
                    continue;
                }
                var coords = fields.get("waypointXYZ");
                var name = fields.get("name");
                if (coords == null || !coords.isJsonArray() || coords.getAsJsonArray().size() != 3 ||
                    name == null || !name.isJsonPrimitive() || !name.getAsJsonPrimitive().isString() ||
                    !new com.google.gson.JsonPrimitive("minecraft:overworld").equals(fields.get("dimension"))) continue;
                var xyz = coords.getAsJsonArray();
                var site = new Site(id, name.getAsString(), "minecraft:overworld",
                    List.of(integer(xyz.get(0)), integer(xyz.get(1)), integer(xyz.get(2))));
                if (site.valid()) destinations.put(id, site);
            } catch (NumberFormatException | ArithmeticException malformed) {
                // A bad optional waypoint must not disable progress for the rest of the book.
            }
        }
        sites = Map.copyOf(destinations);
        Files.createDirectories(dir);
        if (!Files.isDirectory(dir.getParent(), NOFOLLOW_LINKS) || !Files.isDirectory(dir, NOFOLLOW_LINKS))
            throw new IOException("Invalid quest exchange directory");
    }

    private void publish(String name, Object value) throws IOException {
        Path temp = Files.createTempFile(dir, "quest-", ".tmp");
        try {
            Files.writeString(temp, JSON.toJson(value));
            Files.move(temp, dir.resolve(name), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(temp);
        }
    }

    private void finish(String error) throws IOException {
        Ack ack = results.computeIfAbsent(pending.nonce, n -> new Ack(n, error == null, error));
        publish("ack.json", ack);
        pending = null;
    }

    void poll(State state, long now, Send send) throws IOException {
        if (!state.equals(last) || now - lastPublished >= 2700) {
            publish("state.json", state);
            last = state;
            lastPublished = now;
        }
        if (pending != null) {
            if (results.containsKey(pending.nonce) || pending.applied(state)) finish(null);
            else if (now - sent >= 8000) finish("FTB did not confirm this action");
            return;
        }
        if (!Files.isRegularFile(inbox, NOFOLLOW_LINKS)) return;
        // Claim one atomic message. A second writer cannot lose its next request to our cleanup.
        Path claimed = dir.resolve("claimed.json");
        Files.move(inbox, claimed, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        try {
            if (Files.size(claimed) > 4096) return;
            pending = JSON.fromJson(Files.readString(claimed), Request.class);
        } catch (RuntimeException malformed) {
            return;
        } finally {
            Files.deleteIfExists(claimed);
        }
        if (pending == null || pending.nonce == null || !pending.nonce.matches("[A-Za-z0-9_-]{1,128}")) {
            pending = null;
            return;
        }
        var quest = quests.get(pending.id);
        if (!session.equals(pending.session) || !WORLD.equals(pending.world) || !PACK.equals(pending.pack)) {
            finish("Wrong session or world");
        } else if (quest == null || pending.action == null ||
                !List.of("complete", "pin", "unpin").contains(pending.action) ||
                ("complete".equals(pending.action) && !"checkmark".equals(quest.completion))) {
            finish("Unsupported quest action");
        } else if (results.containsKey(pending.nonce) || pending.applied(state)) {
            finish(null);
        } else {
            sent = now;
            try {
                send.submit(quest, pending.action);
            } catch (ReflectiveOperationException | RuntimeException | LinkageError failure) {
                finish("FTB rejected the request");
            }
        }
    }
}
