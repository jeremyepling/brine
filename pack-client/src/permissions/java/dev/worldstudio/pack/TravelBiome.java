package dev.worldstudio.pack;

import net.minecraft.server.level.ServerPlayer;

final class TravelBiome {
    static String current(ServerPlayer player) {
        var pos = player.blockPosition();
        return player.level().getBiome(pos.getX(), pos.getY(), pos.getZ()).unwrapKey()
            .map(TravelPlatform::id).orElse("unknown biome");
    }
}
