package dev.worldstudio.pack;

import com.google.gson.Gson;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Properties;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

// Separate daily files per writer. Never use a world name or a request as a path.
final class ActivityJournal {
    record Context(String profile, String world, String dimension, String mode,
                   String version, String minecraft, String loader) {}
    private record Event(int schema, String event, UUID session, UUID id, long time,
                         String source, String text, Context context, Boolean canGive, Boolean canControl,
                         String status, String message) {}
    private static final Gson JSON = new Gson();
    private static final Properties BUILD = build();
    private static final ThreadPoolExecutor IO = new ThreadPoolExecutor(0, 1, 10, TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(512), task -> {
            var thread = new Thread(task, "brine journal");
            thread.setDaemon(true);
            return thread;
        }, (task, executor) -> warn());
    private static boolean warned;
    private static synchronized void warn() {
        if (!warned) System.getLogger("brine").log(System.Logger.Level.WARNING,
            "Could not save brine history. Check the local journal directory.");
        warned = true;
    }

    private static Properties build() {
        var props = new Properties();
        try (var input = ActivityJournal.class.getResourceAsStream("/brine.properties")) {
            if (input != null) props.load(input);
        } catch (IOException ignored) {}
        return props;
    }

    static Context context(Path game, Path save, String dimension, String mode) {
        return new Context(game.toAbsolutePath().normalize().getFileName().toString(),
            save.toAbsolutePath().normalize().getFileName().toString(), dimension, mode,
            BUILD.getProperty("version"), BUILD.getProperty("minecraft"), BUILD.getProperty("loader"));
    }

    static void request(Exchange.TextRequest request, Context context, boolean give, boolean control) {
        queue(new Event(1, "request", request.session(), request.id(), request.time(), "chat", request.text(),
            context, give, control, null, null));
    }

    static void result(UUID session, UUID id, Outcome outcome) {
        if (id != null) queue(new Event(1, "result", session, id, System.currentTimeMillis(),
            null, null, null, null, null, outcome.status(), outcome.message()));
    }

    private static Path directory() {
        String override = System.getenv("BRINE_HISTORY_DIR");
        return override == null || override.isBlank() ? Path.of(System.getProperty("user.home"), ".brine", "history")
            : Path.of(override);
    }

    private static LocalDate cleaned;
    static void maintain() { IO.execute(() -> {
        try { cleanup(directory(), LocalDate.now(ZoneOffset.UTC)); }
        catch (IOException | RuntimeException ex) { warn(); }
    }); }

    private static void queue(Event event) {
        IO.execute(() -> {
            try {
                var json = JSON.toJsonTree(event).getAsJsonObject();
                var context = json.remove("context");
                if (context != null) context.getAsJsonObject().entrySet().forEach(e -> json.add(e.getKey(), e.getValue()));
                LocalDate day = Instant.ofEpochMilli(event.time).atZone(ZoneOffset.UTC).toLocalDate();
                Path dir = directory();
                cleanup(dir, day);
                append(dir, day, JSON.toJson(json));
            } catch (IOException | RuntimeException ex) { warn(); }
        });
    }

    static void append(Path dir, LocalDate day, String line) throws IOException {
        Files.createDirectories(dir);
        if (!Files.isDirectory(dir, LinkOption.NOFOLLOW_LINKS) ||
            !Files.notExists(dir.resolve("paused"), LinkOption.NOFOLLOW_LINKS)) return;
        var file = dir.resolve(day + "-game-" + ProcessHandle.current().pid() + ".jsonl");
        Files.writeString(file, line + "\n", StandardOpenOption.CREATE, StandardOpenOption.APPEND, LinkOption.NOFOLLOW_LINKS);
    }

    static void cleanup(Path dir, LocalDate today) throws IOException {
        if (today.equals(cleaned) || !Files.isDirectory(dir, LinkOption.NOFOLLOW_LINKS)) return;
        try (var files = Files.newDirectoryStream(dir, "*.jsonl")) {
            for (Path file : files) {
                String name = file.getFileName().toString();
                if (name.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}-(game|host)-[0-9]+\\.jsonl") &&
                    name.substring(0, 10).compareTo(today.minusDays(29).toString()) < 0 &&
                    Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) Files.deleteIfExists(file);
            }
        }
        cleaned = today;
    }
}
