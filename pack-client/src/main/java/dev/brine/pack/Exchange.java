package dev.brine.pack;

import com.google.gson.Gson;
import java.io.IOException;
import java.nio.file.FileSystemException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import java.util.function.IntPredicate;

// Each world, dimension and player lifetime gets a fresh ID. Host replies carry only structured actions, never executable text.
final class Exchange {
    record Heartbeat(UUID session, long pid, long time, boolean ready, boolean creative, boolean canGive, String player,
                     boolean canControl, ActivityJournal.Context context, Focus focus) {
        Heartbeat(UUID session, long pid, long time, boolean ready, boolean creative, boolean canGive, String player,
                  boolean canControl) {
            this(session, pid, time, ready, creative, canGive, player, canControl, null, null);
        }
        Heartbeat(UUID session, long pid, long time, boolean ready, boolean creative, boolean canGive, String player) {
            this(session, pid, time, ready, creative, canGive, player, false);
        }
    }
    record TextRequest(UUID session, UUID id, long time, String text, Focus focus) {
        TextRequest(UUID session, UUID id, long time, String text) { this(session, id, time, text, null); }
    }
    record CommandInventory(UUID session, UUID id, long time, List<String> commands, List<String> gamerules) {}
    record Enchant(String id, int level) {}
    record EnchantmentEntry(String id, String name, int maxLevel) {}
    record Action(String kind, String value, String rule, List<Enchant> enchants, String held) {
        boolean valid() {
            if ("quest_map".equals(kind))
                return value != null && value.matches("[1-9][0-9]{0,5}") && rule == null && held == null && enchants == null;
            if ("enchant".equals(kind))
                return "".equals(value) && rule == null && held != null && !held.isBlank() && held.length() <= 256
                    && validEnchants(enchants);
            return Focus.query(this) || Controls.command(this, false) != null || TravelActions.valid(this) || PlayerToolsActions.valid(this);
        }
    }

    private static boolean validEnchants(List<Enchant> list) {
        return list != null && !list.isEmpty() && list.size() <= 16 && list.stream().allMatch(e ->
            e != null && e.id != null && e.id.length() <= 256 && e.id.matches("[a-z0-9_.-]+:[a-z0-9_./-]+")
            && e.level >= 1 && e.level <= 255);
    }

    record CatalogRequest(UUID session, UUID id, long time) {}
    record Entry(String itemId, String name, int maxStack, String mod) {}
    record Catalog(UUID session, UUID id, long time, List<Entry> items, List<EnchantmentEntry> enchantments, String held, String heldName, String armor) {
        Catalog(UUID session, UUID id, long time, List<Entry> items) { this(session, id, time, items, List.of(), "", "", ""); }
    }
    record Supply(String itemId, int count, Integer maxStack, List<Enchant> enchants) {
        Supply(String itemId, int count, Integer maxStack) { this(itemId, count, maxStack, null); }
        Supply(String itemId, int count) { this(itemId, count, null); }

        // Older hosts can send plain stacks up to 64. A catalog-aware host must still
        // agree with the stack limit on the integrated server at the time of delivery.
        boolean valid() {
            return itemId != null && itemId.length() <= 256 && itemId.matches("[a-z0-9_.-]+:[a-z0-9_./-]+")
                && (enchants == null || validEnchants(enchants)) && count > 0
                && (maxStack == null ? count <= 64 : maxStack <= 99 && count <= maxStack);
        }

        boolean fits(int liveMax) {
            return count <= liveMax && (maxStack == null || maxStack == liveMax);
        }
    }
    record Reply(UUID session, UUID id, long time, String message, List<Supply> items, Action action, UUID journalId, Focus.Reference reference) {
        Reply(UUID session, UUID id, long time, String message, List<Supply> items, Action action) {
            this(session, id, time, message, items, action, null, null);
        }
        Reply(UUID session, UUID id, long time, String message, List<Supply> items) {
            this(session, id, time, message, items, null);
        }
    }

    private static final Gson JSON = new Gson();
    private final Path directory;
    private final HashSet<UUID> consumed = new HashSet<>();
    private final HashSet<UUID> requested = new HashSet<>();
    final UUID session = UUID.randomUUID();
    // Server snapshot for the next heartbeat only. Delivery checks current authority again.
    volatile boolean canGive, canControl;

    Exchange(Path directory) { this.directory = directory; }

    void publish(Heartbeat value) throws IOException {
        Files.createDirectories(directory);
        write("heartbeat.json", value);
    }

    // File I/O and JSON for the large snapshot run off the render thread. Session and
    // request IDs prevent an old file from satisfying a different host request.
    void publish(Catalog value) throws IOException {
        if (!session.equals(value.session)) throw new IllegalArgumentException("Wrong catalog session.");
        write("catalog.json", value);
    }

    record PlayerReply(UUID session, UUID id, long time, PlayerSnapshot player) {}

    void publish(PlayerReply value) throws IOException {
        if (!session.equals(value.session)) throw new IllegalArgumentException("Wrong player session.");
        write("player.json", value);
    }

    void publish(CommandInventory value) throws IOException {
        if (!session.equals(value.session)) throw new IllegalArgumentException("Wrong commands session.");
        write("commands.json", value);
    }

    void publish(TextRequest value) throws IOException {
        if (!session.equals(value.session) || value.text == null || value.text.isBlank() || value.text.length() > 512)
            throw new IllegalArgumentException("Invalid local Brine request.");
        Path slot = directory.resolve("text-request.json");
        try {
            if (fresh(Files.getLastModifiedTime(slot, LinkOption.NOFOLLOW_LINKS).toMillis(), value.time()))
                throw new java.nio.file.FileAlreadyExistsException(slot.toString());
        } catch (java.nio.file.NoSuchFileException available) { /* consumed */ }
        write("text-request.json", value);
    }

    @FunctionalInterface interface Publish { void move() throws IOException; }

    // A Windows reader can briefly deny an atomic replacement. Only the
    // asynchronous snapshot writers may wait. The render loop retries next tick.
    static void replace(Publish publish, boolean background) throws IOException {
        for (int attempt = 0; ; attempt++) {
            try {
                publish.move();
                return;
            } catch (FileSystemException busy) {
                if (!background || attempt >= 4) throw busy;
                try { Thread.sleep(10L << attempt); }
                catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw new IOException("Mailbox write interrupted", interrupted);
                }
            }
        }
    }

    private void write(String filename, Object value) throws IOException {
        if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Invalid Brine directory");
        Path tmp = Files.createTempFile(directory, filename, ".tmp");
        try {
            try (var writer = Files.newBufferedWriter(tmp)) {
                JSON.toJson(value, writer);
            }
            replace(() -> Files.move(tmp, directory.resolve(filename), StandardCopyOption.ATOMIC_MOVE,
                StandardCopyOption.REPLACE_EXISTING), value instanceof Catalog || value instanceof PlayerReply ||
                value instanceof CommandInventory);
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    private <T> T claim(String filename, Class<T> type) throws IOException {
        var file = directory.resolve(filename);
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) return null;
        var claim = directory.resolve("claimed-" + session + ".json");
        Files.move(file, claim, StandardCopyOption.ATOMIC_MOVE);
        try {
            if (Files.size(claim) > 32_768) return null;
            return JSON.fromJson(Files.readString(claim), type);
        } finally {
            Files.deleteIfExists(claim);
        }
    }

    CatalogRequest pollCatalog(long now, boolean ready) throws IOException {
        return pollRequest("catalog-request.json", now, ready && canGive);
    }

    CatalogRequest pollPlayer(long now, boolean ready) throws IOException {
        return pollRequest("player-request.json", now, ready);
    }

    private CatalogRequest pollRequest(String file, long now, boolean ready) throws IOException {
        CatalogRequest r = claim(file, CatalogRequest.class);
        if (r == null || !session.equals(r.session) || r.id == null || !fresh(r.time, now)
                || !requested.add(r.id) || !ready) return null;
        return r;
    }

    // Read-only status is independent of the single-use command/reply queue.
    private record Retry(UUID session, long time, long retryAt, long deadline) {}

    String retryNotice(long now) {
        var file = directory.resolve("retry-" + session + ".json");
        try {
            if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || Files.size(file) > 1024) return null;
            var r = JSON.fromJson(Files.readString(file), Retry.class);
            if (r == null || !session.equals(r.session) || r.time < now - 3000 || r.time > now + 1000 ||
                r.deadline <= now || r.deadline > now + 91_000 || r.retryAt < 0 || r.retryAt > now + 86_400_000)
                return null;
            String prefix = "[brine] Codex rate limited. ";
            if (r.retryAt == 0) return prefix + "Waiting to retry.";
            if (r.retryAt <= now) return null;
            long seconds = (r.retryAt - now + 999) / 1000;
            return prefix + (r.retryAt >= r.deadline ? "Retry in " + seconds + "s exceeds timeout."
                : "Retrying in " + seconds + "s.");
        } catch (IOException | RuntimeException ignored) {
            return null; // A missing or malformed status must never block a real reply.
        }
    }

    Reply poll(long now) throws IOException {
        Reply reply = claim("reply.json", Reply.class);
        if (reply == null || !session.equals(reply.session) || reply.id == null ||
            reply.message == null || reply.message.length() > 2048 || !fresh(reply.time, now)) return null;
        if (!consumed.add(reply.id)) return null;
        if (reply.action != null && (!reply.action.valid() || reply.items != null && !reply.items.isEmpty())) return null;
        if (reply.items != null && (reply.items.size() > 12 || reply.items.stream().anyMatch(s ->
            s == null || !s.valid()))) return null;
        if (reply.reference != null && !reply.reference.valid(reply.items)) return null;
        return reply;
    }

    static boolean fresh(long time, long now) { return time >= now - 15_000 && time <= now + 2_000; }

    static boolean authorized(boolean privateGame, boolean samePlayerAndWorld, boolean spectator, boolean permission) {
        return privateGame && samePlayerAndWorld && !spectator && permission;
    }

    boolean mayGive(Reply reply, long now, boolean ready, boolean authorizedNow) {
        return ready && authorizedNow &&
            session.equals(reply.session) && fresh(reply.time, now);
    }

    static int[] emptySlots(int needed, int capacity, IntPredicate empty) {
        int[] slots = new int[needed];
        int found = 0;
        for (int i = 0; i < capacity && found < needed; i++) {
            if (empty.test(i)) slots[found++] = i;
        }
        return found == needed ? slots : null;
    }
}
