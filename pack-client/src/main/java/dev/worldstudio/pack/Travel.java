package dev.worldstudio.pack;

import java.io.IOException;
import java.util.function.BooleanSupplier;
import net.minecraft.core.BlockPos;
import net.minecraft.core.HolderSet;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.tags.TagKey;
import net.minecraft.world.entity.Pose;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.levelgen.structure.Structure;
import net.minecraft.world.level.storage.LevelResource;
import net.minecraft.world.phys.Vec3;

final class Travel {
    static boolean valid(Exchange.Action action) { return TravelActions.valid(action); }
    static String permission(Exchange.Action action) { return TravelActions.permission(action); }

    private static TravelPlaces.Spot current(ServerPlayer player) {
        return new TravelPlaces.Spot(TravelPlatform.id(player.level().dimension()),
            player.getX(), player.getY(), player.getZ());
    }

    static Outcome apply(MinecraftServer server, ServerPlayer player, Exchange.Action action, BooleanSupplier authorized) {
        if (!valid(action) || !authorized.getAsBoolean()) return Outcome.refused("Your game changed. Try again.");
        if (action.kind().equals("locate"))
            return TravelActions.locate(action.value(), TravelPlatform.structuresEnabled(server),
                id -> nearest((ServerLevel) player.level(), player.blockPosition(), id));
        var here = current(player);
        if (action.kind().equals("position")) return Outcome.answered("You are at " + here.display() + ". Biome is " + TravelBiome.current(player) + ".");
        try {
            return TravelPlaces.apply(server.getWorldPath(LevelResource.ROOT), player.getUUID(), action, here,
                destination -> move(player, here, destination, authorized));
        } catch (IOException ex) {
            return Outcome.failed("Could not read or save places in this world.");
        }
    }

    private static String nearest(ServerLevel level, BlockPos origin, String id) {
        var registry = level.registryAccess().lookupOrThrow(Registries.STRUCTURE);
        HolderSet<Structure> choices;
        if (id.startsWith("#")) {
            choices = registry.get(TagKey.create(Registries.STRUCTURE, TravelPlatform.parse(id.substring(1)))).orElse(null);
        } else {
            var key = ResourceKey.create(Registries.STRUCTURE, TravelPlatform.parse(id));
            choices = registry.get(key).map(holder -> HolderSet.direct(holder)).orElse(null);
        }
        if (choices == null || choices.size() == 0) return null;
        // Vanilla's random-spread radius counts placement regions, not blocks. Never mark the result explored.
        var generator = level.getChunkSource().getGenerator();
        var hit = generator.findNearestMapStructure(level, choices, origin, 5, false);
        if (hit == null) return null;
        var pos = hit.getFirst();
        long distance = Math.round(Math.hypot(pos.getX() - origin.getX(), pos.getZ() - origin.getZ()));
        return "[" + pos.getX() + ", ~, " + pos.getZ() + "] (" + distance + " blocks away)";
    }

    private static boolean move(ServerPlayer player, TravelPlaces.Spot here, TravelPlaces.Spot destination,
                                BooleanSupplier authorized) {
        if (player.isSpectator() || player.isPassenger() || player.isVehicle() || player.isSleeping() ||
                player.isFallFlying() || player.isChangingDimension() || !safe(player, destination)) return false;
        // Loading a distant chunk can take time. Check again before committing this one trip.
        if (!authorized.getAsBoolean() || !here.equals(current(player)) || !TravelPlatform.move(player, destination))
            return false;
        player.setDeltaMovement(Vec3.ZERO);
        player.resetFallDistance();
        return destination.equals(current(player));
    }

    private static boolean safe(ServerPlayer player, TravelPlaces.Spot spot) {
        var level = player.level();
        var body = player.getDimensions(Pose.STANDING).makeBoundingBox(spot.x(), spot.y(), spot.z());
        var border = level.getWorldBorder();
        if (body.minX < border.getMinX() || body.maxX > border.getMaxX() ||
                body.minZ < border.getMinZ() || body.maxZ > border.getMaxZ()) return false;

        // Include the floor and every occupied cell even when the player straddles a chunk edge.
        var min = BlockPos.containing(body.minX, body.minY - 1e-6, body.minZ);
        var max = BlockPos.containing(Math.nextDown(body.maxX), Math.nextDown(body.maxY), Math.nextDown(body.maxZ));
        if (!level.isInWorldBounds(min) || !level.isInWorldBounds(max)) return false;
        for (int x = min.getX() >> 4; x <= max.getX() >> 4; x++)
            for (int z = min.getZ() >> 4; z <= max.getZ() >> 4; z++) level.getChunk(x, z);
        if (!level.noCollision(player, body)) return false;
        for (var pos : BlockPos.betweenClosed(min, max)) {
            var state = level.getBlockState(pos);
            var block = state.getBlock();
            if (!state.getFluidState().isEmpty() || block == Blocks.FIRE || block == Blocks.SOUL_FIRE ||
                block == Blocks.MAGMA_BLOCK || block == Blocks.CACTUS || block == Blocks.SWEET_BERRY_BUSH ||
                block == Blocks.WITHER_ROSE || block == Blocks.POWDER_SNOW || block == Blocks.CAMPFIRE ||
                block == Blocks.SOUL_CAMPFIRE || block == Blocks.POINTED_DRIPSTONE || block == Blocks.NETHER_PORTAL ||
                block == Blocks.END_PORTAL || block == Blocks.END_GATEWAY) return false;
        }

        // Require actual support under the center, including partial surfaces such as slabs.
        var floor = BlockPos.containing(spot.x(), spot.y() - 1e-6, spot.z());
        double x = spot.x() - floor.getX(), y = spot.y() - floor.getY(), z = spot.z() - floor.getZ();
        return level.getBlockState(floor).getCollisionShape(level, floor).toAabbs().stream()
            .anyMatch(box -> Math.abs(box.maxY - y) < 1e-6 &&
                x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ);
    }
}
