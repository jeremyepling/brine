package dev.worldstudio.pack;

import java.util.List;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.level.GameRules;

final class RuleNames {
    static final boolean MODERN = false;

    static List<String> available(MinecraftServer server) {
        var names = new java.util.ArrayList<String>();
        GameRules.visitGameRuleTypes(new GameRules.GameRuleTypeVisitor() {
            @Override public <T extends GameRules.Value<T>> void visit(GameRules.Key<T> key, GameRules.Type<T> type) {
                names.add(key.getId());
            }
        });
        return names.stream().sorted().toList();
    }
}
