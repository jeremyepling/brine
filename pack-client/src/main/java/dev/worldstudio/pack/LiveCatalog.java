package dev.worldstudio.pack;

import com.mojang.logging.LogUtils;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.function.Function;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;

// A short-lived cursor over the running game's items. Minecraft objects and translated
// components are read on the client thread. Only plain records leave that thread.
final class LiveCatalog {
    final Exchange.CatalogRequest request;
    private final Iterator<Item> cursor = BuiltInRegistries.ITEM.iterator();
    private final List<Exchange.Entry> rows = new ArrayList<>();
    private final HashMap<String, String> labels = new HashMap<>();
    private final Function<String, String> modName;
    private int skipped;

    LiveCatalog(Exchange.CatalogRequest request, Function<String, String> modName) {
        this.request = request;
        this.modName = modName;
    }

    boolean scan(Level level) {
        // Budget a few milliseconds per tick for very large or heavily scripted packs.
        long start = System.nanoTime();
        while (cursor.hasNext()) {
            Item item = cursor.next();
            try {
                add(level, item);
            } catch (RuntimeException ex) {
                // A modded item can require context or components for its display name.
                if (skipped++ == 0) LogUtils.getLogger().warn("Could not describe Studio item {}", BuiltInRegistries.ITEM.getKey(item), ex);
            }
            if (System.nanoTime() - start >= 3_000_000) return false;
        }
        return true;
    }

    private void add(Level level, Item item) {
        // Match the plain stack constructed by StackLookup for a grant.
        var stack = new ItemStack(item);
        if (stack.isEmpty() || !stack.isItemEnabled(level.enabledFeatures())) return;
        var id = BuiltInRegistries.ITEM.getKey(item);
        int max = stack.getMaxStackSize();
        if (id == null || max < 1 || max > 99) return;
        String mod = labels.computeIfAbsent(id.getNamespace(), modName);
        String name = stack.getHoverName().getString();
        rows.add(new Exchange.Entry(id.toString(), name.isBlank() ? id.getPath() : name, max, mod));
    }

    Exchange.Catalog snapshot(long now) {
        return new Exchange.Catalog(request.session(), request.id(), now, List.copyOf(rows));
    }
}
