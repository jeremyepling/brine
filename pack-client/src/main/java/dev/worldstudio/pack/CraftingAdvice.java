package dev.worldstudio.pack;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.item.crafting.ShapedRecipe;
import net.minecraft.world.item.crafting.ShapelessRecipe;

// Use the integrated server's current recipes, including datapack replacements.
// Do not assemble, consume or fabricate a recipe for a custom machine.
final class CraftingAdvice {
    static Outcome describe(MinecraftServer server, String id) {
        var item = StackLookup.resolve(new Exchange.Supply(id, 1));
        if (item.isEmpty()) return Outcome.refused("That item is unavailable.");
        for (var holder : server.getRecipeManager().getRecipes()) {
            var recipe = holder.value();
            if (!(recipe instanceof ShapedRecipe || recipe instanceof ShapelessRecipe)) continue;
            try {
                var result = RecipeView.result(server, recipe);
                if (result.isEmpty() || !result.is(item.getItem())) continue;
                var inputs = RecipeView.inputs(recipe);
                if (inputs.isEmpty() || inputs.size() > 9 || inputs.stream().anyMatch(String::isEmpty)) continue;
                int width = recipe instanceof ShapedRecipe shaped ? shaped.getWidth() : 0;
                if (width < 0 || width > 3 || width > 0 && inputs.size() % width != 0) continue;
                var rows = new ArrayList<String>();
                int step = width == 0 ? inputs.size() : width;
                for (int i = 0; i < inputs.size(); i += step)
                    rows.add(String.join(" | ", inputs.subList(i, i + step)));
                return Outcome.answered("One recipe for " + result.getCount() + " " + id +
                    (width == 0 ? " (any order): " : " (rows, - means empty): ") + String.join(" / ", rows));
            } catch (RuntimeException ignored) {
                // Modded displays can require unavailable components or a custom crafting station.
            }
        }
        return new Outcome("not_found", "No readable crafting grid recipe for " + id +
            ". Check your recipe viewer for machines or other methods.");
    }
}
