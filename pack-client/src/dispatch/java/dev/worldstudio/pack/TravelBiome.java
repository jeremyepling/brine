package dev.worldstudio.pack;

import net.minecraft.server.level.ServerPlayer;

final class TravelBiome {
    static String current(ServerPlayer player) {
        return player.level().getBiome(player.blockPosition()).unwrapKey().map(TravelPlatform::id).orElse("unknown biome");
    }
}
