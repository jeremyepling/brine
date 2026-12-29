package dev.brine.pack;

import dev.brine.pack.TravelPlaces.Spot;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

class TravelTest {
    @Test void legacyPlacesSurviveRenameAndNeverOverrideNewerChanges() throws IOException {
        stationary("mark", "base", home);
        var current = world.resolve("brine-places-" + owner + ".json");
        var legacy = Files.move(current, world.resolve("worldstudio-places-" + owner + ".json"));
        var original = Files.readString(legacy);
        stationary("mark", "mine", mine);
        assertTrue(Files.readString(current).contains("base"));
        assertTrue(Files.readString(current).contains("mine"));
        assertEquals(original, Files.readString(legacy));
        stationary("mark", "third", home);
        assertTrue(Files.readString(current).contains("mine"));
    }

    @TempDir Path world;
    private final UUID owner = UUID.randomUUID();
    private final Spot home = new Spot("minecraft:overworld", -0.25, 63.5, 4.25);
    private final Spot mine = new Spot("minecraft:overworld", 501.5, -32.0, -21.5);

    private static Exchange.Action action(String kind, String value) {
        return new Exchange.Action(kind, value, null, null, null);
    }

    private String stationary(String kind, String name, Spot here) throws IOException {
        return TravelPlaces.apply(world, owner, action(kind, name), here, spot -> fail("Unexpected trip to " + spot)).message();
    }

    @Test void onlyRecognizedActionsAndFixedCommandsCanCrossTheExchange() {
        for (String kind : List.of("mark", "travel", "forget")) {
            assertTrue(action(kind, "west farm-1_a").valid());
            assertTrue(action(kind, "a".repeat(40)).valid());
            for (var name : List.of("", " house", "x ", "x  y", "x\n", "BASE", "@s", "../x", "x".repeat(41)))
                assertFalse(action(kind, name).valid());
        }
        for (String kind : List.of("places", "position", "back")) {
            assertTrue(action(kind, "").valid());
            assertFalse(action(kind, "x").valid());
        }
        assertFalse(new Exchange.Action("travel", "home", "x", null, null).valid());
        assertFalse(new Exchange.Action("travel", "home", null, List.of(), null).valid());
        assertFalse(new Exchange.Action("travel", "home", null, null, "x").valid());
        assertFalse(action("locate", "village\ngive @s stone").valid());
        assertEquals("locate", TravelActions.permission(action("locate", "village")));
        assertEquals("teleport", TravelActions.permission(action("back", "")));
        assertEquals("teleport", TravelActions.permission(action("travel", "home")));
        assertNull(TravelActions.permission(action("mark", "home")));
        assertNull(TravelActions.permission(action("position", "")));
    }

    @Test void locateSkipsDisabledWorldsAndReportsOnlyLocalMisses() {
        assertEquals("Could not locate a village. Structure generation is disabled in this world.",
            TravelActions.locate("village", false, id -> fail("Attempted disabled search")).message());
        assertEquals("Unknown structure.", TravelActions.locate("minecraft:village", true, id -> fail()).message());
        assertEquals("Nearest village at [27, ~, -3] (6 blocks away).", TravelActions.locate("village", true, id -> {
            assertEquals("#minecraft:village", id);
            return "[27, ~, -3] (6 blocks away)";
        }).message());
        assertTrue(TravelActions.locate("outpost", true, id -> {
            assertEquals("minecraft:pillager_outpost", id);
            return null;
        }).message().contains("nearby in this dimension"));
    }

    @Test void reopensOnlyTheCurrentWorldAndPlayerAndUpdatesOrForgetsByName() throws IOException {
        stationary("mark", "base", home);
        assertEquals("base at -1, 63, 4 in minecraft:overworld", stationary("places", "", mine));
        assertFalse(TravelPlaces.apply(world, UUID.randomUUID(), action("places", ""), home, spot -> fail()).message().contains("base"));
        var other = Files.createDirectory(world.resolve("other"));
        assertFalse(TravelPlaces.apply(other, owner, action("places", ""), home, spot -> fail()).message().contains("base"));
        stationary("mark", "base", mine);
        assertEquals("base at 501, -32, -22 in minecraft:overworld", stationary("places", "", home));
        stationary("forget", "base", mine);
        assertTrue(stationary("travel", "base", home).contains("No saved place"));
    }

    @Test void backSwapsOnlyAfterSuccessAndCannotCrossDimensions() throws IOException {
        stationary("mark", "base", home);
        assertTrue(stationary("back", "", mine).contains("No previous"));
        assertTrue(TravelPlaces.apply(world, owner, action("travel", "base"), mine, spot -> {
            assertEquals(home, spot);
            return true;
        }).message().contains("Traveled"));
        var nether = new Spot("minecraft:the_nether", home.x(), home.y(), home.z());
        assertTrue(stationary("back", "", nether).contains("minecraft:overworld"));
        assertTrue(stationary("travel", "base", nether).contains("minecraft:overworld"));
        assertTrue(stationary("travel", "base", home).contains("already there"));
        assertTrue(TravelPlaces.apply(world, owner, action("back", ""), home, spot -> false).message().contains("stopped"));
        TravelPlaces.apply(world, owner, action("back", ""), home, spot -> {
            assertEquals(mine, spot);
            return true;
        });
        TravelPlaces.apply(world, owner, action("back", ""), mine, spot -> {
            assertEquals(home, spot);
            return true;
        });
    }

    @Test void boundedSaveAllowsUpdatesWhenFullAndPreservesCorruptRecords() throws IOException {
        for (int i = 0; i < 32; i++) stationary("mark", "place" + i, home);
        assertTrue(stationary("mark", "extra", mine).contains("Forget"));
        assertTrue(stationary("mark", "place0", mine).contains("Updated"));
        Path file = world.resolve("brine-places-" + owner + ".json");
        for (String bad : List.of("not JSON", "{\"places\":{\"base\":{\"dimension\":\"minecraft:overworld\"}}}",
                "{\"places\":{},\"back\":{\"dimension\":\"minecraft:overworld\",\"x\":3e8,\"y\":64,\"z\":0}}")) {
            Files.writeString(file, bad);
            assertThrows(IOException.class, () -> stationary("mark", "base", mine));
            assertEquals(bad, Files.readString(file));
        }
    }
}
