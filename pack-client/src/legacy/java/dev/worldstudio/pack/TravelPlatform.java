package dev.worldstudio.pack;

import java.util.Set;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;

final class TravelPlatform {
    static String id(ResourceKey<?> key) { return key.location().toString(); }

    static ResourceLocation parse(String id) { return ResourceLocation.parse(id); }

    static boolean structuresEnabled(MinecraftServer server) {
        return server.getWorldData().worldGenOptions().generateStructures();
    }

    static boolean move(ServerPlayer player, TravelPlaces.Spot spot) {
        return player.teleportTo(player.serverLevel(), spot.x(), spot.y(), spot.z(), Set.of(),
            player.getYRot(), player.getXRot());
    }
}
