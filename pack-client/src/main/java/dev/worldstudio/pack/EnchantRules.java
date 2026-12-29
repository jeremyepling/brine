package dev.worldstudio.pack;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiPredicate;
import java.util.function.Function;

// Validate the entire set before constructing a changed component. Existing levels stay read-only.
final class EnchantRules {
    record Option<T>(T value, int min, int max, boolean supported) {}

    static <T> Map<T, Integer> plan(List<Exchange.Enchant> requested, Map<T, Integer> existing,
            Function<String, Option<T>> resolve, BiPredicate<T, T> compatible) {
        if (requested == null || requested.isEmpty() || requested.size() > 16) return Map.of();
        var pending = new LinkedHashMap<T, Integer>();
        var occupied = new HashMap<>(existing);
        for (var request : requested) {
            if (request == null || request.id() == null) return Map.of();
            var option = resolve.apply(request.id());
            int level = request.level();
            if (option == null || !option.supported() || level < Math.max(1, option.min()) ||
                level > Math.min(255, option.max())) return Map.of();
            var candidate = option.value();
            if (pending.containsKey(candidate) || occupied.getOrDefault(candidate, 0) >= level) return Map.of();
            for (var other : occupied.keySet()) {
                if (!candidate.equals(other) && !compatible.test(candidate, other)) return Map.of();
            }
            pending.put(candidate, level);
            occupied.put(candidate, level);
        }
        return pending;
    }

    // A replacement with identical data is still a different held item.
    record Held<T>(int slot, T original, T copy, String token) {
        boolean matches(int selection, T stack, BiPredicate<T,T> sameContents) {
            return slot == selection && stack == original && sameContents.test(stack, copy);
        }
    }
}
