package dev.worldstudio.pack;

import java.util.List;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;

final class GiveAccess {
    static boolean allowed(MinecraftServer server, ServerPlayer player) {
        return allowed(server, player, "give");
    }

    static boolean allowed(MinecraftServer server, ServerPlayer player, String root) {
        var command = server.getCommands().getDispatcher().getRoot().getChild(root);
        return command != null && command.canUse(player.createCommandSourceStack());
    }

    static List<String> visible(MinecraftServer server, ServerPlayer player) {
        var source = player.createCommandSourceStack();
        return server.getCommands().getDispatcher().getRoot().getChildren().stream()
            .filter(node -> node.canUse(source)).map(node -> node.getName()).sorted().toList();
    }
}
