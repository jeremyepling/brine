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
    record Supply(String itemId, int count) {}
    record Reply(UUID session, UUID id, long time, String message, List<Supply> items) {}

    private static final Gson JSON = new Gson();
    private final Path directory;
    private final HashSet<UUID> consumed = new HashSet<>();
    final UUID session = UUID.randomUUID();
    // Server snapshot for the next heartbeat only. Delivery checks current authority again.
    volatile boolean canGive;

    Exchange(Path directory) { this.directory = directory; }

    void publish(Heartbeat value) throws IOException {
        Files.createDirectories(directory);
        if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Invalid Studio directory");
        Path tmp = Files.createTempFile(directory, "pulse-", ".tmp");
        try {
            Files.writeString(tmp, JSON.toJson(value));
            Files.move(tmp, directory.resolve("heartbeat.json"), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    Reply poll(long now) throws IOException {
        var file = directory.resolve("reply.json");
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) return null;
        var claim = directory.resolve("claimed-" + session + ".json");
        Files.move(file, claim, StandardCopyOption.ATOMIC_MOVE);
        try {
            if (Files.size(claim) > 32_768) return null;
            Reply reply = JSON.fromJson(Files.readString(claim), Reply.class);
            if (reply == null || !session.equals(reply.session) || reply.id == null ||
                reply.message == null || reply.message.length() > 2048 || !fresh(reply.time, now)) return null;
            if (!consumed.add(reply.id)) return null;
            if (reply.items != null && (reply.items.size() > 12 || reply.items.stream().anyMatch(s ->
                s == null || s.count < 1 || s.count > 64 || s.itemId == null || s.itemId.length() > 256 ||
                !s.itemId.matches("[a-z0-9_.-]+:[a-z0-9_./-]+")))) return null;
            return reply;
        } finally {
            Files.deleteIfExists(claim);
        }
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
