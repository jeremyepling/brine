package dev.worldstudio.menu;

import com.google.gson.Gson;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.lang.reflect.InvocationTargetException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import net.minecraft.client.Minecraft;

/** One private, read-only request at a time. Block & Brush owns the report and all atlas access. */
final class StudioPaintRequest {
    private static final Gson JSON = new Gson();
    private static int ticks;
    private static Path directory;

    static void tick(Minecraft client) {
        if (++ticks % 5 != 0 || client.player == null) return;
        if (directory == null) directory = client.gameDirectory.toPath().toAbsolutePath().normalize().resolveSibling("chat-loop");
        var file = directory.resolve("paint-request.json");
        if (!Files.isRegularFile(file) || !StudioMenuClient.inLab(client)) return;
        try {
            if (Files.size(file) > 4096) return;
            var request = JsonParser.parseString(Files.readString(file)).getAsJsonObject();
            String nonce = request.get("id").getAsString();
            if (!nonce.matches("[0-9a-f-]{36}")) return;
            var reply = directory.resolve("paint-" + nonce + ".json");
            if (Files.exists(reply)) return;
            var ids = new ArrayList<String>();
            for (var entry : request.getAsJsonArray("row")) {
                String id = entry.getAsString();
                if (!id.matches("minecraft:[a-z0-9_]{1,65}(\\[axis=[xyz]\\])?") || ids.size() == 9) return;
                ids.add(id);
            }
            if (ids.isEmpty()) return;
            String json;
            try {
                var api = Class.forName("net.j40climb.mallet.client.PaintAtlasV1");
                var result = api.getMethod("describe", List.class).invoke(null, List.copyOf(ids));
                json = JSON.toJson(Map.of("id", nonce, "report", result));
            } catch (InvocationTargetException e) {
                json = JSON.toJson(Map.of("id", nonce, "error", "Block & Brush could not study this row. Check the block names."));
            } catch (ReflectiveOperationException | LinkageError e) {
                json = JSON.toJson(Map.of("id", nonce, "error", "Install Block & Brush with PaintAtlasV1 in this lab."));
            }
            if (!Files.exists(file) || !Files.readString(file).contains(nonce)) return;
            var pending = directory.resolve("paint-" + nonce + ".tmp");
            Files.writeString(pending, json);
            Files.move(pending, reply, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException | RuntimeException ignored) {
            // The listener may withdraw an interrupted request. A malformed file never triggers a world action.
        }
    }
}
