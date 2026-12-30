package dev.brine.pack;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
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
    private record Campaign(int schemaVersion, String pack, List<Quest> quests) {}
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
