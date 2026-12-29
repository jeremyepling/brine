package dev.worldstudio.pack;

import java.util.Set;
import net.minecraft.resources.Identifier;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;

final class TravelPlatform {
    static String id(ResourceKey<?> key) { return key.identifier().toString(); }

    static Identifier parse(String id) { return Identifier.parse(id); }

    static boolean structuresEnabled(MinecraftServer server) {
        return server.getWorldGenSettings().options().generateStructures();
    }

    static boolean move(ServerPlayer player, TravelPlaces.Spot spot) {
        return player.teleportTo(player.level(), spot.x(), spot.y(), spot.z(), Set.of(),
            player.getYRot(), player.getXRot(), false);
    }
}
