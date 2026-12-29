package dev.worldstudio.pack;

import net.minecraft.core.Registry;
import net.minecraft.core.registries.Registries;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.enchantment.Enchantment;

final class EnchantRegistry {
    static Registry<Enchantment> current(ServerPlayer player) {
        return player.level().registryAccess().lookupOrThrow(Registries.ENCHANTMENT);
    }

    static int selected(Player player) { return player.getInventory().getSelectedSlot(); }
}
