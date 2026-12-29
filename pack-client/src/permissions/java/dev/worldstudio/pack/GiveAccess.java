package dev.worldstudio.pack;

import net.minecraft.commands.CommandPermissionLevels;
import net.minecraft.commands.Commands;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;

final class GiveAccess {
    static boolean allowed(MinecraftServer server, ServerPlayer player) {
        // 26.4 replaced dispatcher access with a parse box. Use the vanilla /give check.
        return Commands.hasPermission(CommandPermissionLevels.LEVEL_GAMEMASTERS).test(player.createCommandSourceStack());
    }
}
