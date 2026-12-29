package dev.worldstudio.pack;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class PlayerToolsTest {
    private static Exchange.Action action(String kind, String value, String rule) {
        return new Exchange.Action(kind, value, rule, null, null);
    }

    @Test void makesOnlySelfTargetedVanillaCommands() {
        var effect = action("effect", "night_vision", "3600");
        var clear = action("clearEffect", "night_vision", null);
        var levels = action("experience", "100", "levels");
        var points = action("experience", "10000", "points");

        assertEquals("effect", PlayerToolsActions.permission(effect));
        assertEquals("effect give @s minecraft:night_vision 3600 0", PlayerToolsActions.command(effect));
        assertEquals("effect", PlayerToolsActions.permission(clear));
        assertEquals("effect clear @s minecraft:night_vision", PlayerToolsActions.command(clear));
        assertEquals("experience", PlayerToolsActions.permission(levels));
        assertEquals("experience add @s 100 levels", PlayerToolsActions.command(levels));
        assertEquals("experience add @s 10000 points", PlayerToolsActions.command(points));
        assertTrue(effect.valid());
        assertTrue(clear.valid());
        assertTrue(levels.valid());
        assertTrue(points.valid());
    }

    @Test void rejectsUnknownEffectsUnexpectedFieldsAndOverflow() {
        var token = UUID.randomUUID().toString();
        for (var invalid : List.of(
                action("effect", "wither", "30"),
                action("effect", "minecraft:speed", "30"),
                action("effect", "speed @a", "30"),
                action("effect", "speed", "30 5"),
                action("effect", "speed", "3601"),
                action("effect", "speed", null),
                action("effect", "speed", "infinite"),
                action("clearEffect", "", null),
                action("clearEffect", "speed", "30"),
                action("experience", "101", "levels"),
                action("experience", "10001", "points"),
                action("experience", "2147483648", "points"),
                action("experience", "0", "points"),
                action("experience", "-1", "points"),
                action("experience", "3", "set"),
                new Exchange.Action("effect", "speed", "30", null, token),
                new Exchange.Action("clearEffect", "speed", null, List.of(), null))) {
            assertNull(PlayerToolsActions.permission(invalid), invalid.toString());
            assertNull(PlayerToolsActions.command(invalid), invalid.toString());
            assertFalse(invalid.valid(), invalid.toString());
        }
    }

    @Test void repairRequiresAnExactEquipmentTargetAndToken() {
        var token = UUID.randomUUID().toString();
        for (var target : List.of("hand", "armor")) {
            var valid = new Exchange.Action("repair", target, null, null, token);
            assertEquals("item", PlayerToolsActions.permission(valid));
            assertNull(PlayerToolsActions.command(valid));
            assertTrue(valid.valid());
        }
        assertFalse(action("repair", "hand", null).valid());
        assertFalse(new Exchange.Action("repair", "inventory", null, null, token).valid());
        assertFalse(new Exchange.Action("repair", "armor", null, null, "").valid());
        assertFalse(new Exchange.Action("repair", "armor", null, null, token + " ").valid());
        assertFalse(new Exchange.Action("repair", "hand", "all", null, token).valid());
        assertFalse(new Exchange.Action("repair", "hand", null, List.of(), token).valid());
    }
}
