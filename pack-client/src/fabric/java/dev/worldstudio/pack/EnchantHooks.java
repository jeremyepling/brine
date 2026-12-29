package dev.worldstudio.pack;

import net.minecraft.core.Holder;
import net.minecraft.core.HolderLookup;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.enchantment.EnchantmentHelper;
import net.minecraft.world.item.enchantment.Enchantment;
import net.minecraft.world.item.enchantment.ItemEnchantments;

final class EnchantHooks {
    static boolean supports(ItemStack stack, Holder<Enchantment> enchant) {
        return stack.is(Items.ENCHANTED_BOOK) || enchant.value().canEnchant(stack);
    }

    static ItemEnchantments effective(ItemStack stack, HolderLookup.Provider registries) {
        return EnchantmentHelper.getEnchantmentsForCrafting(stack);
    }
}
