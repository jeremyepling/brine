package dev.worldstudio.pack;

import java.util.List;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.crafting.Recipe;

final class RecipeView {
    static ItemStack result(MinecraftServer server, Recipe<?> recipe) {
        return recipe.getResultItem(server.registryAccess());
    }

    static List<String> inputs(Recipe<?> recipe) {
        return recipe.getIngredients().stream().map(slot -> {
            if (slot.isEmpty()) return "-";
            var options = slot.getItems();
            return options.length == 0 ? "" : options[0].getHoverName().getString();
        }).toList();
    }
}
