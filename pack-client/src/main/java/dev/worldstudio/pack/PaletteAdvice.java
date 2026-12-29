package dev.worldstudio.pack;

import java.util.List;
import net.minecraft.core.Direction;

// Optional client-only bridge. Block & Brush owns all texture analysis and palette selection.
final class PaletteAdvice {
    static Outcome describe(Exchange.Action action) {
        try {
            var atlas = Class.forName("net.j40climb.mallet.client.PaintAtlasV1");
            var direction = action.rule() == null ? Direction.NORTH : Direction.byName(action.rule());
            var report = atlas.getMethod("describe", List.class, Direction.class, int.class, int.class)
                .invoke(null, List.of(action.value()), direction, 42, 4);
            var study = field(report, "study");
            for (var alternative : (List<?>) field(study, "alternatives")) {
                var row = ((List<?>) field(alternative, "row")).stream().map(Object::toString)
                    .filter(id -> !action.value().equals(id)).distinct().limit(4).toList();
                if (!row.isEmpty()) return Outcome.answered("Block & Brush suggests pairing " + action.value()
                    + " with " + String.join(", ", row) + ". Try them in small groups beside the base.");
            }
            return new Outcome("not_found", "Block & Brush found no matching swatches for " + action.value() + ".");
        } catch (ClassNotFoundException | NoSuchMethodException | LinkageError ex) {
            return Outcome.refused("Palette matching needs a compatible Block & Brush client.");
        } catch (ReflectiveOperationException | RuntimeException ex) {
            return Outcome.refused("Block & Brush could not read that face. Try another solid block.");
        }
    }

    private static Object field(Object object, String accessor) throws ReflectiveOperationException {
        return object.getClass().getMethod(accessor).invoke(object);
    }
}
