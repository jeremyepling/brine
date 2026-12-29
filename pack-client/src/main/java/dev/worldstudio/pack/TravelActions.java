package dev.worldstudio.pack;

import java.util.Map;
import java.util.function.Function;

// Only constants from this table can reach the structure registry.
final class TravelActions {
    private static final Map<String, String> STRUCTURES = Map.of(
        "village", "#minecraft:village", "mineshaft", "#minecraft:mineshaft",
        "stronghold", "minecraft:stronghold", "mansion", "minecraft:mansion",
        "monument", "minecraft:monument", "outpost", "minecraft:pillager_outpost",
        "fortress", "minecraft:fortress", "ancient_city", "minecraft:ancient_city",
        "trial_chambers", "minecraft:trial_chambers");

    static boolean name(String value) {
        return value != null && value.matches("[a-z0-9][a-z0-9 _-]{0,39}") &&
            !value.endsWith(" ") && !value.contains("  ");
    }

    static boolean valid(Exchange.Action action) {
        if (action == null || action.kind() == null || action.value() == null || action.rule() != null ||
                action.held() != null || action.enchants() != null) return false;
        return switch (action.kind()) {
            case "mark", "travel", "forget" -> name(action.value());
            case "places", "position", "back" -> action.value().isEmpty();
            case "locate" -> STRUCTURES.containsKey(action.value());
            default -> false;
        };
    }

    static String permission(Exchange.Action action) {
        return switch (action.kind()) {
            case "travel", "back" -> "teleport";
            case "locate" -> "locate";
            default -> null;
        };
    }

    static Outcome locate(String structure, boolean enabled, Function<String, String> search) {
        String id = STRUCTURES.get(structure);
        if (id == null) return Outcome.refused("Unknown structure.");
        String name = structure.replace('_', ' ');
        String missing = "Could not locate " + ("aeiou".indexOf(name.charAt(0)) >= 0 ? "an " : "a ") + name;
        if (!enabled) return Outcome.refused(missing + ". Structure generation is disabled in this world.");
        String result = search.apply(id);
        return result == null ? new Outcome("not_found", missing + " nearby in this dimension. Try searching from another area.")
            : Outcome.answered("Nearest " + name + " at " + result + ".");
    }
}
