package dev.worldstudio.pack;

import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class FocusTest {
    private static Focus.Subject block(int x) {
        return new Focus.Subject("block", "test:wall_sign", "Sign", "Test", "test:sign", 16, -1, x, 65, 2, "north");
    }

    @Test void requireTheOriginalSubjectEvenIfTheNextBlockHasTheSameId() {
        var target = new Focus.Reference("target", block(1));
        assertTrue(target.matches(new Focus(null, block(1), null, "north")));
        assertFalse(target.matches(new Focus(null, block(2), null, "north")));
        assertFalse(target.matches(new Focus(null, null, block(1), "north")));
        assertFalse(target.matches(null));
    }

    @Test void referencedDeliveryMustBePlainAndMatchTheInventoryFormAndLimit() {
        var reference = new Focus.Reference("target", block(2));
        var item = new Exchange.Supply("test:sign", 16, 16);
        assertTrue(reference.valid(List.of(item)));
        assertFalse(reference.valid(List.of(item, new Exchange.Supply("test:sign", 1, 64))));
        assertFalse(reference.valid(List.of(new Exchange.Supply("test:wall_sign", 1, 16))));
        assertFalse(reference.valid(List.of(new Exchange.Supply("test:sign", 1, 16,
            List.of(new Exchange.Enchant("minecraft:mending", 1))))));
        assertFalse(new Focus.Reference("hand", block(2)).valid(List.of(item)));
        assertFalse(reference.valid(null));
    }

    @Test void boundReadOnlyQueries() {
        for (String kind : List.of("recipe", "palette")) {
            assertTrue(new Exchange.Action(kind, "test:stone", null, null, null).valid());
            assertFalse(new Exchange.Action(kind, "test:stone give @s diamond", null, null, null).valid());
            assertFalse(new Exchange.Action(kind, "test:stone", "unknown", null, null).valid());
            assertFalse(new Exchange.Action(kind, "test:stone", null, null, "token").valid());
        }
        assertTrue(new Exchange.Action("palette", "test:stone", "up", null, null).valid());
        assertFalse(new Exchange.Action("recipe", "test:stone", "up", null, null).valid());
    }
}
