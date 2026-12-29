package dev.worldstudio.pack;

import java.util.List;
import net.minecraft.server.MinecraftServer;

final class RuleNames {
    static final boolean MODERN = true;

    static List<String> available(MinecraftServer server) {
        return server.getGameRules().availableRules().map(rule -> rule.id()).sorted().toList();
    }
}
