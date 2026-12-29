package dev.worldstudio.pack;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class EnchantRulesTest {
    private static final String SILK = "minecraft:silk_touch", FORTUNE = "minecraft:fortune";
    private static final String EFFICIENCY = "minecraft:efficiency", LOYALTY = "minecraft:loyalty";

    private static Exchange.Enchant ask(String id, int level) { return new Exchange.Enchant(id, level); }

    private static Map<String,Integer> plan(Map<String, Integer> present, List<Exchange.Enchant> request) {
        return EnchantRules.plan(request, present, id -> switch (id) {
            case EFFICIENCY -> new EnchantRules.Option<>(id, 1, 5, true);
            case SILK -> new EnchantRules.Option<>(id, 1, 1, true);
            case FORTUNE -> new EnchantRules.Option<>(id, 1, 3, true);
            case LOYALTY -> new EnchantRules.Option<>(id, 1, 3, false);
            default -> null;
        }, (a,b) -> !Set.of(a,b).equals(Set.of(SILK, FORTUNE)));
    }

    @Test void upgradesAndAdditionsPreserveUnrelatedEntries() {
        var existing = Map.of(EFFICIENCY, 2, "minecraft:unbreaking", 3);
        var requested = List.of(ask(EFFICIENCY, 5), ask(FORTUNE, 3));
        assertEquals(Map.of(EFFICIENCY, 5, FORTUNE, 3), plan(existing, requested));
        assertEquals(Map.of(EFFICIENCY, 2, "minecraft:unbreaking", 3), existing);
    }

    @Test void aConflictWithTheStackOrWithinTheRequestRejectsEverything() {
        var first = ask(EFFICIENCY, 4);
        var silk = ask(SILK, 1);
        var fortune = ask(FORTUNE, 3);
        assertTrue(plan(Map.of(SILK, 1), List.of(first, fortune)).isEmpty());
        assertTrue(plan(Map.of(), List.of(first, silk, fortune)).isEmpty());
        assertTrue(plan(Map.of(), List.of(first, fortune, silk)).isEmpty());
        assertTrue(plan(Map.of(), List.of(first, ask(LOYALTY, 3))).isEmpty());
        assertTrue(plan(Map.of(), List.of(first, ask("unknown:enchant", 1))).isEmpty());
    }

    @Test void emptyDuplicateExcessiveAndNonUpgradeLevelsFail() {
        assertTrue(plan(Map.of(), List.of()).isEmpty());
        assertTrue(plan(Map.of(), Collections.nCopies(17, ask(SILK,1))).isEmpty());
        assertTrue(plan(Map.of(), List.of(ask(EFFICIENCY, 2), ask(EFFICIENCY, 3))).isEmpty());
        for (int level : new int[]{-1, 0, 1, 2, 6, 256}) {
            assertTrue(plan(Map.of(EFFICIENCY, 2), List.of(ask(EFFICIENCY, level))).isEmpty());
        }
    }

    @Test void heldCheckRejectsAnIdenticalReplacementAnotherSlotAndAnInPlaceChange() {
        var held = new StringBuilder("named pickaxe x1");
        var mark = new EnchantRules.Held<>(2, held, new StringBuilder(held), "token");
        java.util.function.BiPredicate<StringBuilder,StringBuilder> same =
                (a,b) -> a.toString().contentEquals(b);
        assertTrue(mark.matches(2, held, same));
        assertFalse(mark.matches(2, new StringBuilder(held), same));
        assertFalse(mark.matches(3, held, same));
        held.append(" + silk touch");
        assertFalse(mark.matches(2, held, same));
    }
}
