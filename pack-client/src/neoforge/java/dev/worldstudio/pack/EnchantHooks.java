package dev.worldstudio.pack;

import net.minecraft.core.Holder;
import net.minecraft.core.HolderLookup;
import net.minecraft.core.registries.Registries;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.enchantment.Enchantment;
import net.minecraft.world.item.enchantment.ItemEnchantments;

final class EnchantHooks {
    static boolean supports(ItemStack stack, Holder<Enchantment> enchant) {
        return stack.supportsEnchantment(enchant);
    }

    static ItemEnchantments effective(ItemStack stack, HolderLookup.Provider registries) {
        return stack.getAllEnchantments(registries.lookupOrThrow(Registries.ENCHANTMENT));
    }
}
