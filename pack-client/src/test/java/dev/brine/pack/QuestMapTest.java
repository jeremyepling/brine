package dev.brine.pack;

import com.google.gson.Gson;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.junit.jupiter.api.Assertions.*;

class QuestMapTest {
    private static final long NOW = 1_000_000L;
    @TempDir Path root;

    @Test void loadsOnlyUnambiguousOverworldWaypointsFromRiverside() throws IOException {
        var campaign = Files.writeString(root.resolve("riverside.json"), """
            {"schemaVersion":1,"pack":"riverside","quests":[
              {"ftbId":"5DC2538000010100","taskId":"5DC2538000010101","completion":"checkmark"}
            ],"buildings":[
              {"id":1,"name":"Central Ironworks","dimension":"minecraft:overworld",
               "plotCenterXZ":[320,-500],"waypointXYZ":[321,65,-502]},
              {"id":1.5,"name":"Fractional ID","dimension":"minecraft:overworld","waypointXYZ":[321,65,-502]},
              {"id":4294967297,"name":"Overflow ID","dimension":"minecraft:overworld","waypointXYZ":[321,65,-502]},
              {"id":2,"name":"Parts Shop","dimension":"minecraft:overworld","plotCenterXZ":[420,-500]},
              {"id":3,"name":"Wrong dimension","dimension":"minecraft:the_nether","waypointXYZ":[321,65,-502]},
              {"id":4,"name":"Duplicate A","dimension":"minecraft:overworld","waypointXYZ":[5,65,-7]},
              {"id":4,"name":"Duplicate B","dimension":"minecraft:overworld","waypointXYZ":[6,65,-8]},
              {"id":5,"name":"Out of bounds","dimension":"minecraft:overworld","waypointXYZ":[30000000,65,-502]},
              {"id":6,"name":"Fractional","dimension":"minecraft:overworld","waypointXYZ":[321,65.5,-502]},
              {"id":7,"name":"Above world","dimension":"minecraft:overworld","waypointXYZ":[321,320,-502]},
              {"id":8,"name":"Short waypoint","dimension":"minecraft:overworld","waypointXYZ":[321,65]}
            ]}
            """);
        var guide = new QuestExchange(root, campaign, "joined");
        assertEquals(new QuestExchange.Site(1, "Central Ironworks", "minecraft:overworld", List.of(321, 65, -502)),
            guide.sites.get(1));
        assertEquals(Set.of(1), guide.sites.keySet());
    }

    @Test void acceptsOnlyCanonicalSiteIdsAndNoOtherActionFields() {
        assertTrue(action("1").valid());
        assertTrue(action("999999").valid());
        for (String value : List.of("", "0", "01", "-1", "+1", "1.0", "1000000", " 1", "321 65 -502"))
            assertFalse(action(value).valid(), value);
        assertFalse(action(null).valid());
        assertFalse(new Exchange.Action("quest_map", "1", "rule", null, null).valid());
        assertFalse(new Exchange.Action("quest_map", "1", null, List.of(), null).valid());
        assertFalse(new Exchange.Action("quest_map", "1", null, null, "held").valid());
    }

    @Test void delayedMapReplyCannotTravelToAnotherSessionAndFreshRetryCannotReplay() throws IOException {
        var departed = new Exchange(root);
        var joined = new Exchange(root);
        var delayed = reply(departed, NOW);
        assertNull(poll(joined, delayed), "The earlier world's response reached the new session");
        assertEquals(delayed, poll(departed, delayed), "The delayed action is valid in its original session");
        assertNull(poll(joined, reply(joined, NOW - 15_001)), "An expired response reached the server");

        var fresh = reply(joined, NOW);
        assertEquals(fresh, poll(joined, fresh), "A valid retry in the current session must reach the server");
        assertNull(poll(joined, fresh), "A repeated request reached the server twice");
        var mixed = new Exchange.Reply(joined.session, UUID.randomUUID(), NOW, "Fixture",
            List.of(new Exchange.Supply("minecraft:filled_map", 1)), action("1"));
        assertNull(poll(joined, mixed), "A map action cannot be bundled with an item grant");
    }

    @Test void mapNeedsLiveGivePermissionAndOneEmptyMainInventorySlot() {
        var session = new Exchange(root);
        var map = reply(session, NOW);
        session.canGive = true;
        assertFalse(session.mayGive(map, NOW, true, false), "Permission changed after the host saw the heartbeat");
        assertFalse(session.mayGive(map, NOW, false, true), "The game stopped being ready");
        assertNull(Exchange.emptySlots(1, 36, slot -> false), "A full inventory cannot hold the map");
        assertTrue(session.mayGive(map, NOW, true, true));
        assertArrayEquals(new int[]{35}, Exchange.emptySlots(1, 36, slot -> slot == 35));
    }

    private static Exchange.Action action(String value) {
        return new Exchange.Action("quest_map", value, null, null, null);
    }

    private static Exchange.Reply reply(Exchange session, long time) {
        return new Exchange.Reply(session.session, UUID.randomUUID(), time, "Fixture", null, action("1"));
    }

    private Exchange.Reply poll(Exchange session, Exchange.Reply reply) throws IOException {
        Path mailbox = root.resolve("reply.json");
        Files.writeString(mailbox, new Gson().toJson(reply));
        var response = session.poll(NOW);
        assertFalse(Files.exists(mailbox), "The session did not claim the reply");
        return response;
    }
}
