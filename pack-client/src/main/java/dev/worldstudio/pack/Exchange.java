package dev.worldstudio.pack;

import com.google.gson.Gson;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import java.util.function.IntPredicate;

// Each world, dimension and player lifetime gets a fresh ID. No command strings cross this boundary.
final class Exchange {
    record Heartbeat(UUID session, long pid, long time, boolean ready, boolean creative, boolean canGive, String player) {}
    record CatalogRequest(UUID session, UUID id, long time) {}
    record Entry(String itemId, String name, int maxStack, String mod) {}
    record Catalog(UUID session, UUID id, long time, List<Entry> items) {}
    record Supply(String itemId, int count, Integer maxStack) {
        Supply(String itemId, int count) { this(itemId, count, null); }

        // Older hosts can send plain stacks up to 64. A catalog-aware host must still
        // agree with the stack limit on the integrated server at the time of delivery.
        boolean valid() {
            return itemId != null && itemId.length() <= 256 && itemId.matches("[a-z0-9_.-]+:[a-z0-9_./-]+")
                && count > 0 && (maxStack == null ? count <= 64 : maxStack <= 99 && count <= maxStack);
        }

        boolean fits(int liveMax) {
            return count <= liveMax && (maxStack == null || maxStack == liveMax);
        }
    }
    record Reply(UUID session, UUID id, long time, String message, List<Supply> items) {}

    private static final Gson JSON = new Gson();
    private final Path directory;
    private final HashSet<UUID> consumed = new HashSet<>();
    private final HashSet<UUID> requested = new HashSet<>();
    final UUID session = UUID.randomUUID();
    // Server snapshot for the next heartbeat only. Delivery checks current authority again.
    volatile boolean canGive;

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

    private void write(String filename, Object value) throws IOException {
        if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Invalid Studio directory");
        Path tmp = Files.createTempFile(directory, filename, ".tmp");
        try {
            try (var writer = Files.newBufferedWriter(tmp)) {
                JSON.toJson(value, writer);
            }
            Files.move(tmp, directory.resolve(filename), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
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
        CatalogRequest r = claim("catalog-request.json", CatalogRequest.class);
        if (r == null || !session.equals(r.session) || r.id == null || !fresh(r.time, now)
                || !requested.add(r.id) || !ready || !canGive) return null;
        return r;
    }

    Reply poll(long now) throws IOException {
        Reply reply = claim("reply.json", Reply.class);
        if (reply == null || !session.equals(reply.session) || reply.id == null ||
            reply.message == null || reply.message.length() > 2048 || !fresh(reply.time, now)) return null;
        if (!consumed.add(reply.id)) return null;
        if (reply.items != null && (reply.items.size() > 12 || reply.items.stream().anyMatch(s ->
            s == null || !s.valid()))) return null;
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
