package dev.worldstudio.pack;

import java.util.List;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.crafting.Recipe;
import net.minecraft.world.item.crafting.Ingredient;
import net.minecraft.world.item.crafting.ShapedRecipe;
import net.minecraft.world.item.crafting.display.SlotDisplay;

final class RecipeView {
    static ItemStack result(MinecraftServer server, Recipe<?> recipe) {
        for (var display : recipe.display())
            if (display.result() instanceof SlotDisplay.ItemStackSlotDisplay output) return output.stack().create();
        return ItemStack.EMPTY;
    }

    static List<String> inputs(Recipe<?> recipe) {
        if (recipe instanceof ShapedRecipe shaped)
            return shaped.getIngredients().stream().map(slot -> slot.map(RecipeView::example).orElse("-")).toList();
        return recipe.placementInfo().ingredients().stream().map(RecipeView::example).toList();
    }

    private static String example(Ingredient slot) {
        return slot.items().findFirst().map(holder -> new ItemStack(holder.value()).getHoverName().getString()).orElse("");
    }
}
