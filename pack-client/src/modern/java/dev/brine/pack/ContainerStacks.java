package dev.brine.pack;

import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.ItemStackTemplate;

final class ContainerStacks {
    static ItemStack read(ItemStackTemplate entry) { return entry.create(); }
}
