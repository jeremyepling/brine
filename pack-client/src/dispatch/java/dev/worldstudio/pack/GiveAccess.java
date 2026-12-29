package dev.worldstudio.pack;

import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;

final class GiveAccess {
    static boolean allowed(MinecraftServer server, ServerPlayer player) {
        var give = server.getCommands().getDispatcher().getRoot().getChild("give");
        return give != null && give.canUse(player.createCommandSourceStack());
    }
}
