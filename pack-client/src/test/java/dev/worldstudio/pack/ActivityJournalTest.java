package dev.worldstudio.pack;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

class ActivityJournalTest {
    @TempDir Path dir;

    @Test void onlyJournalFilesExpireAndPausedSkipsWrites() throws Exception {
        var today = LocalDate.of(2026, 12, 29);
        var old = Files.createFile(dir.resolve("2026-11-29-host-742.jsonl"));
        var other = Files.createFile(dir.resolve("2026-11-29-world.jsonl"));
        var boundary = Files.createFile(dir.resolve("2026-11-30-game-24.jsonl"));
        ActivityJournal.cleanup(dir, today);
        assertFalse(Files.exists(old));
        assertTrue(Files.exists(other));
        assertTrue(Files.exists(boundary));
        ActivityJournal.append(dir, today, "{}");
        Files.createFile(dir.resolve("paused"));
        ActivityJournal.append(dir, today, "should not appear");
        assertEquals("{}\n", Files.readString(dir.resolve(today + "-game-" + ProcessHandle.current().pid() + ".jsonl")));
    }

    @Test void contextIsPerSaveAndDoesNotExposeAbsolutePaths() {
        var context = ActivityJournal.context(dir.resolve("profile"), dir.resolve("saves/House/."),
            "minecraft:overworld", "survival");
        assertEquals("profile", context.profile());
        assertEquals("House", context.world());
        assertNotEquals(context.world(), ActivityJournal.context(dir, dir.resolve("other"), "d", "m").world());
    }

    @Test void distinguishReadRefusalAndMutationWithoutMatchingProse() throws Exception {
        var id = UUID.randomUUID();
        var here = new TravelPlaces.Spot("minecraft:overworld", 2.0, 3.0, 4.0);
        for (var kind : new String[]{"travel", "mark", "places"}) {
            var action = new Exchange.Action(kind, kind.equals("places") ? "" : "home", null, null, null);
            var result = TravelPlaces.apply(dir, id, action, here, ignored -> fail());
            assertEquals(switch (kind) {
                case "travel" -> "refused";
                case "mark" -> "applied";
                default -> "answered";
            }, result.status());
        }
    }
}
