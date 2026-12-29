package dev.worldstudio.pack;

import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.ItemStack;

final class StackLookup {
    static ItemStack resolve(Exchange.Supply item) {
        var id = Identifier.tryParse(item.itemId());
        if (id == null) return ItemStack.EMPTY;
        return BuiltInRegistries.ITEM.getOptional(id)
            .map(type -> new ItemStack(type, item.count())).orElse(ItemStack.EMPTY);
    }
}
