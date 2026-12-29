package dev.worldstudio.pack;

import java.util.function.Function;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.EntityHitResult;
import net.minecraft.world.phys.HitResult;

final class LiveFocus {
    private final Function<String, String> modName;

    LiveFocus(Function<String, String> modName) { this.modName = modName; }

    Focus capture(Minecraft client) {
        var player = client.player;
        if (client.level == null || player == null) return null;
        Focus.Subject hand = null, target = null, ground = null;
        try {
            var stack = player.getMainHandItem();
            if (!stack.isEmpty()) {
                var id = BuiltInRegistries.ITEM.getKey(stack.getItem());
                hand = subject("item", id.toString(), new ItemStack(stack.getItem()).getHoverName().getString(),
                    id.getNamespace(), stack.getItem(), EnchantRegistry.selected(player), BlockPos.ZERO, "");
            }
        } catch (RuntimeException ignored) {} // A modded display name may require private stack data.
        try {
            var hit = client.hitResult;
            if (hit instanceof BlockHitResult block && hit.getType() == HitResult.Type.BLOCK)
                target = block(client, block.getBlockPos(), block.getDirection().getName());
            else if (hit instanceof EntityHitResult entity) {
                var type = entity.getEntity().getType();
                var id = BuiltInRegistries.ENTITY_TYPE.getKey(type);
                target = subject("entity", id.toString(), type.getDescription().getString(),
                    id.getNamespace(), null, -1, entity.getEntity().blockPosition(), "");
            }
        } catch (RuntimeException ignored) {}
        try {
            ground = block(client, BlockPos.containing(player.getX(), player.getY() - 0.01, player.getZ()), "up");
        } catch (RuntimeException ignored) {}
        return new Focus(hand, target, ground, player.getDirection().getName());
    }

    private Focus.Subject block(Minecraft client, BlockPos pos, String face) {
        var state = client.level.getBlockState(pos);
        if (state.isAir()) return null;
        var block = state.getBlock();
        var id = BuiltInRegistries.BLOCK.getKey(block);
        return subject("block", id.toString(), block.getName().getString(), id.getNamespace(), block.asItem(), -1, pos, face);
    }

    private Focus.Subject subject(String kind, String id, String name, String namespace, Item item, int slot,
                                  BlockPos pos, String face) {
        var stack = item == null ? ItemStack.EMPTY : new ItemStack(item);
        String itemId = stack.isEmpty() ? null : BuiltInRegistries.ITEM.getKey(item).toString();
        return new Focus.Subject(kind, id, clean(name), clean(modName.apply(namespace)), itemId,
            stack.isEmpty() ? 0 : stack.getMaxStackSize(), slot, pos.getX(), pos.getY(), pos.getZ(), face);
    }

    private static String clean(String name) {
        return name.substring(0, Math.min(96, name.length())).replaceAll("[\\p{Cntrl}§]", " ");
    }

    // The client already checked that the reference is still under the crosshair or in hand.
    // Check the integrated server's own stack or block again immediately before inventory writes.
    static boolean current(ServerPlayer player, Focus.Reference ref) {
        if (ref == null) return true;
        var expected = ref.subject();
        if ("hand".equals(ref.source())) {
            var hand = player.getMainHandItem();
            return !hand.isEmpty() && EnchantRegistry.selected(player) == expected.slot()
                && BuiltInRegistries.ITEM.getKey(hand.getItem()).toString().equals(expected.itemId());
        }
        var pos = new BlockPos(expected.x(), expected.y(), expected.z());
        if (!player.level().hasChunkAt(pos)) return false;
        var state = player.level().getBlockState(pos);
        return !state.isAir() && BuiltInRegistries.BLOCK.getKey(state.getBlock()).toString().equals(expected.id())
            && BuiltInRegistries.ITEM.getKey(state.getBlock().asItem()).toString().equals(expected.itemId());
    }
}
