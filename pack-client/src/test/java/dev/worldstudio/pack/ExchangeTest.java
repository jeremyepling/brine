package dev.worldstudio.pack;

import com.google.gson.Gson;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

class ExchangeTest {
    @TempDir Path directory;
    private final long now = 1_000_000L;

    private Exchange.Reply request(Exchange session, long time) {
        return new Exchange.Reply(session.session, UUID.randomUUID(), time, "local",
            List.of(new Exchange.Supply("minecraft:stone", 5)));
    }

    private void send(Exchange.Reply reply) throws IOException {
        Files.writeString(directory.resolve("reply.json"), new Gson().toJson(reply));
    }

    @Test void heartbeatReportsReadinessAndIdentity() throws IOException {
        var session = new Exchange(directory);
        session.publish(new Exchange.Heartbeat(session.session, 100, now, false, true, false, "Builder"));
        var beat = JsonParser.parseString(Files.readString(directory.resolve("heartbeat.json"))).getAsJsonObject();
        assertEquals(session.session.toString(), beat.get("session").getAsString());
        assertFalse(beat.get("ready").getAsBoolean());
        assertTrue(beat.get("creative").getAsBoolean());
        assertFalse(beat.get("canGive").getAsBoolean());
        session.publish(new Exchange.Heartbeat(session.session, 100, now + 500, true, false, true, "Builder"));
        var survival = JsonParser.parseString(Files.readString(directory.resolve("heartbeat.json"))).getAsJsonObject();
        assertTrue(survival.get("ready").getAsBoolean());
        assertFalse(survival.get("creative").getAsBoolean());
        assertTrue(survival.get("canGive").getAsBoolean());
    }

    @Test void consumeOnceAndRejectWorldSwitchBeforeFirstFreshReply() throws IOException {
        var departing = new Exchange(directory);
        var reply = request(departing, now);
        send(reply);
        assertEquals(reply, departing.poll(now));
        assertFalse(Files.exists(directory.resolve("reply.json")));
        send(reply);
        assertNull(departing.poll(now));
        send(reply);
        var nextWorld = new Exchange(directory);
        assertNull(nextWorld.poll(now));
        assertFalse(nextWorld.mayGive(reply, now, true, true));
        var fresh = request(nextWorld, now);
        send(fresh);
        assertEquals(fresh, nextWorld.poll(now));
    }

    @Test void recheckEveryConditionOnServer() {
        var session = new Exchange(directory);
        var reply = request(session, now);
        assertTrue(session.mayGive(reply, now, true, true));
        assertFalse(session.mayGive(reply, now, false, true));
        assertFalse(session.mayGive(reply, now + 15_001, true, true));
        session.canGive = true; // The host saw an earlier, valid snapshot.
        assertFalse(session.mayGive(reply, now, true, false));
    }

    @Test void gameModeNeverSubstitutesForGivePermission() {
        // All non-spectators, including Survival players, need the command permission.
        assertTrue(Exchange.authorized(true, true, false, true));
        assertFalse(Exchange.authorized(true, true, false, false));
        assertFalse(Exchange.authorized(true, true, true, true));
        assertFalse(Exchange.authorized(false, true, false, true));
        assertFalse(Exchange.authorized(true, false, false, true));
    }

    @Test void rejectStaleAndMalformedWholeBatches() throws IOException {
        var session = new Exchange(directory);
        for (long invalid : new long[]{now - 15_001, now + 2_001, Long.MIN_VALUE, Long.MAX_VALUE}) {
            send(request(session, invalid));
            assertNull(session.poll(now));
        }
        for (var bad : List.of(new Exchange.Supply("minecraft:stick", 0), new Exchange.Supply("minecraft:stick", 65),
                new Exchange.Supply("stone", 1), new Exchange.Supply("minecraft:stick[custom_name=x]", 1))) {
            send(new Exchange.Reply(session.session, UUID.randomUUID(), now, "local", List.of(new Exchange.Supply("minecraft:stone", 5), bad)));
            assertNull(session.poll(now));
        }
    }

    @Test void oneEmptySlotPerStackOrNoPlan() {
        assertArrayEquals(new int[]{2, 35}, Exchange.emptySlots(2, 36, slot -> slot == 2 || slot == 35));
        assertNull(Exchange.emptySlots(3, 36, slot -> slot == 2 || slot >= 35));
    }
}
