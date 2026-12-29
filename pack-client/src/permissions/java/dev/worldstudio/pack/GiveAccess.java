package dev.worldstudio.pack;

import java.util.List;
import net.minecraft.commands.CommandPermissionLevels;
import net.minecraft.commands.Commands;
import net.minecraft.commands.ParseContext;
import net.minecraft.commands.SuggestionBox;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;

final class GiveAccess {
    static boolean allowed(MinecraftServer server, ServerPlayer player) {
        return allowed(server, player, "give");
    }

    static boolean allowed(MinecraftServer server, ServerPlayer player, String root) {
        // In 26.4 the parse box preserves each root's permission predicate. An
        // unavailable or forbidden literal produces no parsed nodes. Parsing just
        // the root checks even direct item mutations without executing a command.
        return Commands.hasPermission(CommandPermissionLevels.LEVEL_GAMEMASTERS).test(player.createCommandSourceStack())
            && !server.getCommands().parseBox().parse(root, ParseContext.of(player)).isEmpty();
    }

    static List<String> visible(MinecraftServer server, ServerPlayer player) {
        // Read the filtered tree that this player receives, never the server-only tree.
        var packet = server.getCommands().suggestionBox().toPacket(player);
        var root = SuggestionBox.fromPacket(packet).dumpReport().getAsJsonObject();
        if (!root.has("children")) return List.of();
        return root.getAsJsonObject("children").keySet().stream().sorted().toList();
    }
}
