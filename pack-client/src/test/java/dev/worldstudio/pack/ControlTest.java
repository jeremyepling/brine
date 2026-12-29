package dev.worldstudio.pack;

import com.google.gson.Gson;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

class ControlTest {
    @TempDir Path directory;
    private final long now = 10_000_000L;
    private final Gson json = new Gson();

    private static Exchange.Action control(String kind, String value) {
        return new Exchange.Action(kind, value, null, null, null);
    }

    private static String rule(String name, String value, boolean modern) {
        return Controls.command(new Exchange.Action("gamerule", value, name, null, null), modern);
    }

    @Test void controlsAreClosedAndSelfOnly() {
        for (boolean modern : List.of(true, false)) {
            for (String mode : List.of("survival", "creative", "adventure", "spectator"))
                assertEquals("gamemode " + mode, Controls.command(control("gamemode", mode), modern));
            assertEquals("weather clear", Controls.command(control("weather", "clear"), modern));
            assertEquals("difficulty hard", Controls.command(control("difficulty", "hard"), modern));
            assertEquals("time set 6000", Controls.command(control("time", "noon"), modern));
            assertEquals("time set 0", Controls.command(control("time", "sunrise"), modern));
            assertEquals("time set 12000", Controls.command(control("time", "sunset"), modern));
            assertEquals("time set 23999", Controls.command(control("time", "23999"), modern));
            for (var invalid : List.of(control("gamemode", "creative @a"), control("gamemode", "creative\nop"),
                    control("time", "24000"), control("time", "-1"), control("time", "1d"),
                    control("time", "99999999999999999"), control("weather", "clear 10"),
                    control("difficulty", "extreme"), control("execute", "run give @s stone"),
                    new Exchange.Action("weather", "rain", "keepInventory", null, null)))
                assertNull(Controls.command(invalid, modern));
        }
    }

    @Test void translatesRulesIncludingFireRadiusAndEnforcesIntegerLimits() {
        assertEquals("gamerule doFireTick false", rule("doFireTick", "false", false));
        assertEquals("gamerule fire_spread_radius_around_player 0", rule("doFireTick", "false", true));
        assertEquals("gamerule fire_spread_radius_around_player 128", rule("doFireTick", "true", true));
        assertEquals("gamerule advance_time false", rule("doDaylightCycle", "false", true));
        assertEquals("gamerule advance_weather true", rule("doWeatherCycle", "true", true));
        assertEquals("gamerule spawn_phantoms false", rule("doInsomnia", "false", true));
        assertEquals("gamerule respawn_radius 128", rule("spawnRadius", "128", true));
        for (boolean modern : List.of(false, true)) {
            assertNotNull(rule("randomTickSpeed", "0", modern));
            assertNotNull(rule("playersSleepingPercentage", "100", modern));
            assertNull(rule("randomTickSpeed", "101", modern));
            assertNull(rule("playersSleepingPercentage", "-1", modern));
            assertNull(rule("spawnRadius", "129", modern));
            assertNull(rule("keepInventory", "true @a", modern));
            assertNull(rule("allowCommands", "true", modern));
            assertNull(rule("doFireTick", "-1", modern));
        }
    }

    private Exchange.Reply poll(Exchange session, Exchange.Reply reply) throws IOException {
        Files.writeString(directory.resolve("reply.json"), json.toJson(reply));
        return session.poll(now);
    }

    @Test void actionsAreBoundToOneSessionOneRequestAndNeverMixedWithGrants() throws IOException {
        var session = new Exchange(directory);
        var mode = control("gamemode", "spectator");
        var request = new Exchange.Reply(session.session, UUID.randomUUID(), now, "local", null, mode);
        assertEquals(request, poll(session, request));
        assertNull(poll(session, request));
        assertNull(poll(new Exchange(directory), request));
        assertNull(poll(session, new Exchange.Reply(session.session, UUID.randomUUID(), now - 16000, "local", null, mode)));
        assertNull(poll(session, new Exchange.Reply(session.session, UUID.randomUUID(), now, "local",
            List.of(new Exchange.Supply("minecraft:stone", 1)), mode)));
        assertNull(poll(session, new Exchange.Reply(session.session, UUID.randomUUID(), now, "local", null,
            control("command", "gamemode creative"))));
    }

    @Test void heldEnchantNeedsIdentityAndValidChanges() {
        var good = List.of(new Exchange.Enchant("minecraft:sharpness", 4));
        var bad = List.of(new Exchange.Enchant("minecraft:sharpness", 0));
        String held = UUID.randomUUID().toString();
        assertTrue(new Exchange.Action("enchant", "", null, good, held).valid());
        assertFalse(new Exchange.Action("enchant", "", null, good, "").valid());
        assertFalse(new Exchange.Action("enchant", "", null, bad, held).valid());
        assertFalse(new Exchange.Action("enchant", "", null, List.of(), held).valid());
        assertTrue(new Exchange.Supply("minecraft:iron_sword", 1, 1, good).valid());
        assertFalse(new Exchange.Supply("minecraft:iron_sword", 1, 1, bad).valid());
        assertFalse(new Exchange.Supply("minecraft:iron_sword", 1, 1,
            List.of(new Exchange.Enchant("minecraft:sharpness", 256))).valid());
    }

    @Test void localTextAndCommandInventoryRemainSeparateFromExecutableReplies() throws IOException {
        var session = new Exchange(directory);
        var heartbeat = new Exchange.Heartbeat(session.session, 123, now, true, false, false, "Builder", true);
        session.publish(heartbeat);
        assertEquals(heartbeat, json.fromJson(Files.readString(directory.resolve("heartbeat.json")), Exchange.Heartbeat.class));
        var inventory = new Exchange.CommandInventory(session.session, UUID.randomUUID(), now,
            List.of("time", "weather"), List.of("doFireTick"));
        session.publish(inventory);
        assertEquals(inventory, json.fromJson(Files.readString(directory.resolve("commands.json")), Exchange.CommandInventory.class));
        var request = new Exchange.TextRequest(session.session, UUID.randomUUID(), now, "make it noon");
        session.publish(request);
        assertEquals(request, json.fromJson(Files.readString(directory.resolve("text-request.json")), Exchange.TextRequest.class));
        assertNull(session.poll(now));
        var other = new Exchange(directory);
        assertThrows(IllegalArgumentException.class, () -> other.publish(inventory));
        assertThrows(IllegalArgumentException.class, () -> other.publish(request));
    }
}
