package dev.brine.pack;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.enchantment.EnchantmentHelper;

// Copied on the integrated server thread for one request. No raw stack data,
// names, text components, capabilities or references to mutable game objects.
record PlayerSnapshot(float health, float maxHealth, float absorption, int hunger, float saturation,
                      int level, float progress, int totalXp, int xpToNextLevel, int selectedSlot,
                      Stack mainHand, Stack offHand, Armor armor, List<Stack> hotbar, List<Stack> inventory,
                      List<Effect> effects, int air, int maxAir, boolean onFire, boolean truncated) {
    record Armor(Stack head, Stack chest, Stack legs, Stack feet) {}
    record Effect(String id, int level, int ticks) {}
    record Stack(Integer slot, String id, int count, Integer durability, Integer maxDurability,
                 List<Exchange.Enchant> enchants, List<Stack> contents) {}

    static PlayerSnapshot capture(ServerPlayer player) {
        var reader = new Reader(player);
        var food = player.getFoodData();
        var main = reader.stack(player.getMainHandItem(), null, 0);
        var off = reader.stack(player.getOffhandItem(), null, 0);
        var armor = new Armor(reader.worn(EquipmentSlot.HEAD), reader.worn(EquipmentSlot.CHEST),
            reader.worn(EquipmentSlot.LEGS), reader.worn(EquipmentSlot.FEET));
        List<Stack> hotbar = new ArrayList<>(), inventory = new ArrayList<>();
        for (int slot = 0; slot < 36; slot++) {
            var item = player.getInventory().getItem(slot);
            if (item.isEmpty()) continue;
            var row = slot == EnchantRegistry.selected(player) && main != null
                ? new Stack(slot, main.id(), main.count(), main.durability(), main.maxDurability(), main.enchants(), main.contents())
                : reader.stack(item, slot, 0);
            (slot < 9 ? hotbar : inventory).add(row);
        }
        var effects = player.getActiveEffects().stream().limit(32).map(effect -> new Effect(
            BuiltInRegistries.MOB_EFFECT.getKey(effect.getEffect().value()).toString(),
            effect.getAmplifier() + 1, effect.getDuration())).toList();
        int needed = player.getXpNeededForNextLevel();
        return new PlayerSnapshot(player.getHealth(), player.getMaxHealth(), player.getAbsorptionAmount(),
            food.getFoodLevel(), food.getSaturationLevel(), player.experienceLevel, player.experienceProgress,
            player.totalExperience, Math.max(0, needed - (int)Math.floor(player.experienceProgress * needed)),
            EnchantRegistry.selected(player), main, off, armor, hotbar, inventory, effects, player.getAirSupply(),
            player.getMaxAirSupply(), player.isOnFire(), reader.truncated || player.getActiveEffects().size() > 32);
    }

    private static final class Reader {
        private final ServerPlayer player;
        private int remaining = 192;
        private boolean truncated;

        Reader(ServerPlayer player) { this.player = player; }

        Stack worn(EquipmentSlot slot) { return stack(player.getItemBySlot(slot), null, 0); }

        Stack stack(ItemStack stack, Integer slot, int depth) {
            if (stack.isEmpty()) return null;
            var children = new ArrayList<Stack>();
            var container = stack.get(DataComponents.CONTAINER);
            var bundle = stack.get(DataComponents.BUNDLE_CONTENTS);
            if (container != null) contents(children, container.nonEmptyItems(), ContainerStacks::read, depth);
            if (bundle != null) contents(children, bundle.items(), ContainerStacks::read, depth);
            var enchantments = EnchantmentHelper.getEnchantmentsForCrafting(stack);
            var entries = new ArrayList<Exchange.Enchant>();
            for (var key : enchantments.keySet()) {
                if (entries.size() >= 16) { truncated = true; break; }
                var id = EnchantRegistry.current(player).getKey(key.value());
                if (id != null) entries.add(new Exchange.Enchant(id.toString(), enchantments.getLevel(key)));
            }
            int max = stack.getMaxDamage();
            return new Stack(slot, BuiltInRegistries.ITEM.getKey(stack.getItem()).toString(), stack.getCount(),
                max > 0 ? max - stack.getDamageValue() : null, max > 0 ? max : null,
                entries.isEmpty() ? null : entries, children.isEmpty() ? null : children);
        }

        <T> void contents(List<Stack> out, Iterable<T> items, Function<T, ItemStack> read, int depth) {
            for (var entry : items) {
                var item = read.apply(entry);
                if (item.isEmpty()) continue;
                if (depth >= 3 || remaining <= 0) { truncated = true; break; }
                remaining--;
                out.add(stack(item, null, depth + 1));
            }
        }
    }
}
