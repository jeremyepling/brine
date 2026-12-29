package dev.worldstudio.pack;

import java.util.List;
import java.util.Objects;

// Plain registry identity only. No custom names, block-entity data or stack components.
record Focus(Subject hand, Subject target, Subject ground, String facing) {
    record Subject(String kind, String id, String name, String mod, String itemId,
                   int maxStack, int slot, int x, int y, int z, String face) {}

    record Reference(String source, Subject subject) {
        boolean valid(List<Exchange.Supply> items) {
            return subject != null && source != null && switch (source) {
                case "hand" -> "item".equals(subject.kind) && subject.slot >= 0 && subject.slot < 9;
                case "ground", "target" -> "block".equals(subject.kind);
                default -> false;
            } && subject.id != null && subject.itemId != null && subject.maxStack > 0 &&
                items != null && !items.isEmpty() && items.stream().allMatch(item ->
                item != null && item.enchants() == null && subject.itemId.equals(item.itemId()) &&
                Objects.equals(item.maxStack(), subject.maxStack));
        }

        boolean matches(Focus current) {
            return current != null && subject != null && subject.equals(switch (source) {
                case "hand" -> current.hand;
                case "ground" -> current.ground;
                case "target" -> current.target;
                default -> null;
            });
        }
    }

    static boolean query(Exchange.Action action) {
        return ("recipe".equals(action.kind()) || "palette".equals(action.kind()))
            && action.value() != null && action.value().length() <= 256
            && action.value().matches("[a-z0-9_.-]+:[a-z0-9_./-]+") && action.held() == null && action.enchants() == null
            && (action.rule() == null || "palette".equals(action.kind()) &&
                List.of("up","down","north","south","east","west").contains(action.rule()));
    }
}
