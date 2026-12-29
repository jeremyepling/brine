package dev.worldstudio.pack;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import java.util.WeakHashMap;
import net.minecraft.core.Holder;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.enchantment.Enchantment;
import net.minecraft.world.item.enchantment.EnchantmentHelper;
import net.minecraft.world.item.enchantment.ItemEnchantments;

// Read the current integrated server's datapack registry on demand. Never cache registry holders across worlds.
final class Enchantments {
    private static final WeakHashMap<ServerPlayer, EnchantRules.Held<ItemStack>> HELD = new WeakHashMap<>();

    static List<Exchange.EnchantmentEntry> entries(ServerPlayer player) {
        var registry = EnchantRegistry.current(player);
        var entries = new ArrayList<Exchange.EnchantmentEntry>();
        for (var enchant : registry) {
            var id = registry.getKey(enchant);
            if (id == null || enchant.getMaxLevel() < 1) continue;
            var name = enchant.description().getString();
            entries.add(new Exchange.EnchantmentEntry(id.toString(), name.isBlank() ? id.getPath() : name,
                    Math.min(255, enchant.getMaxLevel())));
        }
        entries.sort(Comparator.comparing(Exchange.EnchantmentEntry::id));
        return List.copyOf(entries);
    }

    // Session and request expiry are checked by PackClient. The token adds an exact hand check,
    // without serializing private stack components to disk or exposing them to the host.
    static synchronized String held(ServerPlayer player) {
        var stack = player.getMainHandItem();
        if (stack.isEmpty()) {
            HELD.remove(player);
            return "";
        }
        int slot = EnchantRegistry.selected(player);
        var mark = HELD.get(player);
        if (mark == null || !mark.matches(slot, stack, ItemStack::matches)) {
            mark = new EnchantRules.Held<>(slot, stack, stack.copy(), UUID.randomUUID().toString());
            HELD.put(player, mark);
        }
        return mark.token();
    }

    // Only called on a detached grant stack or a copy of the held stack. Change just the enchantment
    // component and only after all restrictions, including modded item rules, have passed.
    static boolean apply(ServerPlayer player, ItemStack stack, List<Exchange.Enchant> requested) {
        if (stack.isEmpty() || !EnchantmentHelper.canStoreEnchantments(stack)) return false;
        var registry = EnchantRegistry.current(player);
        var byId = new HashMap<String, Holder<Enchantment>>();
        for (var enchant : registry) {
            var id = registry.getKey(enchant);
            if (id != null) byId.put(id.toString(), registry.wrapAsHolder(enchant));
        }
        var stored = EnchantmentHelper.getEnchantmentsForCrafting(stack);
        var effective = EnchantHooks.effective(stack, player.level().registryAccess());
        var existing = new HashMap<Holder<Enchantment>, Integer>();
        for (var key : stored.keySet()) existing.put(key, stored.getLevel(key));
        for (var key : effective.keySet()) existing.merge(key, effective.getLevel(key), Math::max);
        var changes = EnchantRules.plan(requested, existing, id -> {
            var holder = byId.get(id);
            if (holder == null) return null;
            var enchant = holder.value();
            return new EnchantRules.Option<>(holder, enchant.getMinLevel(), enchant.getMaxLevel(),
                    EnchantHooks.supports(stack, holder));
        }, Enchantment::areCompatible);
        if (changes.isEmpty()) return false;
        var updated = new ItemEnchantments.Mutable(stored);
        changes.forEach(updated::set);
        EnchantmentHelper.setEnchantments(stack, updated.toImmutable());
        return true;
    }
}
