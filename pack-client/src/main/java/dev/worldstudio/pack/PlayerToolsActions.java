package dev.worldstudio.pack;

import java.util.Set;

final class PlayerToolsActions {
    private static final Set<String> EFFECTS = Set.of(
        "night_vision", "speed", "haste", "strength", "jump_boost", "regeneration", "resistance",
        "fire_resistance", "water_breathing", "invisibility", "health_boost", "absorption",
        "slow_falling", "dolphins_grace", "luck", "conduit_power");

    static boolean valid(Exchange.Action action) {
        return permission(action) != null;
    }

    static String permission(Exchange.Action action) {
        if (action == null || action.kind() == null || action.value() == null || action.enchants() != null)
            return null;
        String value = action.value();
        String rule = action.rule();
        if ("repair".equals(action.kind())) {
            return rule == null && ("hand".equals(value) || "armor".equals(value)) && isToken(action.held())
                ? "item" : null;
        }
        if (action.held() != null) return null;
        return switch (action.kind()) {
            case "effect" -> EFFECTS.contains(value) && positive(rule, 3600) ? "effect" : null;
            case "clearEffect" -> EFFECTS.contains(value) && rule == null ? "effect" : null;
            case "experience" -> ("levels".equals(rule) && positive(value, 100)
                || "points".equals(rule) && positive(value, 10000)) ? "experience" : null;
            default -> null;
        };
    }

    static String command(Exchange.Action action) {
        if (!valid(action)) return null;
        return switch (action.kind()) {
            case "effect" -> "effect give @s minecraft:" + action.value() + " " + action.rule() + " 0";
            case "clearEffect" -> "effect clear @s minecraft:" + action.value();
            case "experience" -> "experience add @s " + action.value() + " " + action.rule();
            default -> null;
        };
    }

    private static boolean positive(String value, int max) {
        return value != null && value.matches("[1-9][0-9]{0,4}") && Integer.parseInt(value) <= max;
    }

    private static boolean isToken(String value) {
        return value != null && value.matches("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}");
    }
}
