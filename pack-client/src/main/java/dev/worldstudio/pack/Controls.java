package dev.worldstudio.pack;

import java.util.Map;
import java.util.Set;

// Allow only complete, self-targeted actions. Host text, selectors and raw command fragments are never dispatched.
final class Controls {
    private static final Map<String, String> RULES = Map.ofEntries(
        Map.entry("doFireTick", "fire_spread_radius_around_player"),
        Map.entry("doDaylightCycle", "advance_time"),
        Map.entry("doWeatherCycle", "advance_weather"),
        Map.entry("keepInventory", "keep_inventory"),
        Map.entry("mobGriefing", "mob_griefing"),
        Map.entry("doMobSpawning", "spawn_mobs"),
        Map.entry("fallDamage", "fall_damage"),
        Map.entry("fireDamage", "fire_damage"),
        Map.entry("drowningDamage", "drowning_damage"),
        Map.entry("freezeDamage", "freeze_damage"),
        Map.entry("doImmediateRespawn", "immediate_respawn"),
        Map.entry("naturalRegeneration", "natural_health_regeneration"),
        Map.entry("doMobLoot", "mob_drops"),
        Map.entry("doTileDrops", "block_drops"),
        Map.entry("doEntityDrops", "entity_drops"),
        Map.entry("showDeathMessages", "show_death_messages"),
        Map.entry("doInsomnia", "spawn_phantoms"),
        Map.entry("doPatrolSpawning", "spawn_patrols"),
        Map.entry("doTraderSpawning", "spawn_wandering_traders"),
        Map.entry("playersSleepingPercentage", "players_sleeping_percentage"),
        Map.entry("randomTickSpeed", "random_tick_speed"),
        Map.entry("spawnRadius", "respawn_radius"));
    private static final Map<String, Integer> LIMITS = Map.of(
        "playersSleepingPercentage", 100, "randomTickSpeed", 100, "spawnRadius", 128);
    private static final Map<String, String> TIMES = Map.of(
        "day", "1000", "noon", "6000", "night", "13000", "midnight", "18000", "sunrise", "0", "sunset", "12000");

    static String command(Exchange.Action action, boolean modern) {
        if (action == null || action.kind() == null || action.value() == null || action.held() != null ||
            action.enchants() != null || action.rule() != null && !"gamerule".equals(action.kind())) return null;
        String v = action.value();
        return switch (action.kind()) {
            case "weather" -> Set.of("clear", "rain", "thunder").contains(v) ? "weather " + v : null;
            case "time" -> {
                String ticks = TIMES.getOrDefault(v, v);
                yield number(ticks, 23999) ? "time set " + ticks : null;
            }
            case "gamemode" -> Set.of("creative", "survival", "adventure", "spectator").contains(v) ? "gamemode " + v : null;
            case "difficulty" -> Set.of("peaceful", "easy", "normal", "hard").contains(v) ? "difficulty " + v : null;
            case "gamerule" -> rule(action.rule(), v, modern);
            default -> null;
        };
    }

    private static String rule(String key, String value, boolean modern) {
        if (key == null || !RULES.containsKey(key)) return null;
        if (LIMITS.containsKey(key)) {
            if (!number(value, LIMITS.get(key))) return null;
        } else if (!value.equals("true") && !value.equals("false")) return null;
        // On modern versions -1 means unlimited spread. Zero disables it and 128 is the vanilla default.
        if (modern && key.equals("doFireTick")) value = value.equals("true") ? "128" : "0";
        return "gamerule " + (modern ? RULES.get(key) : key) + " " + value;
    }

    private static boolean number(String value, int max) {
        return value.matches("0|[1-9][0-9]{0,4}") && Integer.parseInt(value) <= max;
    }
}
