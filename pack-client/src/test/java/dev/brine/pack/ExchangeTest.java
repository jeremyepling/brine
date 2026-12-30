package dev.brine.pack;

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

    @Test void retryIsSessionBoundExpiresAndCannotConsumeAReply() throws IOException {
        var session = new Exchange(directory);
        Path path = directory.resolve("retry-" + session.session + ".json");
        var json = new Gson();
        var data = new java.util.HashMap<String, Object>();
        data.put("session", session.session);
        data.put("time", now);
        data.put("deadline", now + 90_000);
        data.put("retryAt", now + 42_800);
        Files.writeString(path, json.toJson(data));
        var reply = request(session, now);
        send(reply);
        assertEquals("[brine] Codex rate limited. Retrying in 43s.", session.retryNotice(now));
        assertEquals("[brine] Codex rate limited. Retrying in 42s.", session.retryNotice(now + 1000));
        assertEquals(reply, session.poll(now));
        assertNull(session.retryNotice(now + 3001)); // host vanished
        data.put("retryAt", now + 95_000);
        Files.writeString(path, json.toJson(data));
        assertTrue(session.retryNotice(now).contains("exceeds timeout"));
        data.put("retryAt", now + 1000);
        Files.writeString(path, json.toJson(data));
        assertNull(session.retryNotice(now + 1000));
        data.put("retryAt", 0);
        Files.writeString(path, json.toJson(data));
        assertTrue(session.retryNotice(now).contains("Waiting to retry"));
        data.put("session", UUID.randomUUID());
        Files.writeString(path, json.toJson(data));
        assertNull(session.retryNotice(now));
        Files.writeString(path, "{");
        assertNull(session.retryNotice(now));
        assertNull(session.poll(now));
    }

    private Exchange.Reply request(Exchange session, long time) {
        return new Exchange.Reply(session.session, UUID.randomUUID(), time, "local",
            List.of(new Exchange.Supply("minecraft:stone", 5)));
    }

    private void send(Exchange.Reply reply) throws IOException {
        Files.writeString(directory.resolve("reply.json"), new Gson().toJson(reply));
    }

    private void sendLookup(Exchange.CatalogRequest query) throws IOException {
        Files.writeString(directory.resolve("catalog-request.json"), new Gson().toJson(query));
    }

    @Test void playerStateIsReadOnlyWithoutGiveAndLimitedToThisSessionAndRequest() throws IOException {
        var session = new Exchange(directory);
        var file = directory.resolve("player-request.json");
        var json = new Gson();
        var fresh = new Exchange.CatalogRequest(session.session, UUID.randomUUID(), now);
        assertFalse(session.canGive);
        Files.writeString(file, json.toJson(fresh));
        assertEquals(fresh, session.pollPlayer(now, true));
        Files.writeString(file, json.toJson(fresh));
        assertNull(session.pollPlayer(now, true));
        for (var bad : List.of(new Exchange.CatalogRequest(UUID.randomUUID(), UUID.randomUUID(), now),
                new Exchange.CatalogRequest(session.session, UUID.randomUUID(), now - 20000))) {
            Files.writeString(file, json.toJson(bad));
            assertNull(session.pollPlayer(now, true));
        }
        Files.writeString(file, json.toJson(new Exchange.CatalogRequest(session.session, UUID.randomUUID(), now)));
        assertNull(session.pollPlayer(now, false));
        assertFalse(session.canGive);
    }

    @Test void catalogOnlyAnswersFreshAuthorizedSameSessionRequestsOnce() throws IOException {
        var session = new Exchange(directory);
        var lookup = new Exchange.CatalogRequest(session.session, UUID.randomUUID(), now);
        sendLookup(lookup);
        assertNull(session.pollCatalog(now, true)); // no /give
        session.canGive = true;
        sendLookup(lookup);
        assertNull(session.pollCatalog(now, true)); // permission change cannot revive a rejected request
        sendLookup(new Exchange.CatalogRequest(session.session, UUID.randomUUID(), now));
        assertNull(session.pollCatalog(now, false));
        sendLookup(new Exchange.CatalogRequest(UUID.randomUUID(), UUID.randomUUID(), now));
        assertNull(session.pollCatalog(now, true));
        for (long time : new long[]{now - 15_001, now + 2_001}) {
            sendLookup(new Exchange.CatalogRequest(session.session, UUID.randomUUID(), time));
            assertNull(session.pollCatalog(now, true));
        }
        var fresh = new Exchange.CatalogRequest(session.session, UUID.randomUUID(), now);
        sendLookup(fresh);
        assertEquals(fresh, session.pollCatalog(now, true));
        assertFalse(Files.exists(directory.resolve("catalog-request.json")));
        sendLookup(fresh);
        assertNull(session.pollCatalog(now, true));
    }

    @Test void newRequestReplacesOldLabelsAndStackLimits() throws IOException {
        var session = new Exchange(directory);
        var first = new Exchange.Catalog(session.session, UUID.randomUUID(), now,
            List.of(new Exchange.Entry("mod:component", "Part", 64, "Example"),
                new Exchange.Entry("old:removed", "Removed", 1, "Old")));
        session.publish(first);
        var second = new Exchange.Catalog(session.session, UUID.randomUUID(), now + 1000,
            List.of(new Exchange.Entry("mod:component", "Pi\u00e8ce", 16, "Example")));
        session.publish(second);
        var actual = Files.readString(directory.resolve("catalog.json"));
        assertEquals(second, new Gson().fromJson(actual, Exchange.Catalog.class));
        assertThrows(IllegalArgumentException.class, () -> new Exchange(directory).publish(first));
    }

    @Test void grantChecksLiveMaximumEvenWhenCountWouldStillFit() throws IOException {
        var session = new Exchange(directory);
        var supply = new Exchange.Supply("mod:component", 99, 99);
        var reply = new Exchange.Reply(session.session, UUID.randomUUID(), now, "local", List.of(supply));
        send(reply);
        assertEquals(reply, session.poll(now));
        assertTrue(supply.fits(99));
        assertFalse(supply.fits(64));
        assertFalse(new Exchange.Supply("mod:component", 1, 16).fits(64));
        assertFalse(new Exchange.Supply("mod:component", 17, 16).valid());
        assertFalse(new Exchange.Supply("mod:component", 1, 100).valid());
        assertFalse(new Exchange.Supply("mod:component", 1, 0).valid());
        assertFalse(new Exchange.Supply("mod:component", 2).fits(1));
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
