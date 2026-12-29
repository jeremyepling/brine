package dev.worldstudio.pack;

import java.util.List;
import java.util.UUID;
import java.util.WeakHashMap;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;

final class PlayerTools {
    private static final List<EquipmentSlot> ARMOR = List.of(
        EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET);
    private static final WeakHashMap<ServerPlayer, WornItems> WORN = new WeakHashMap<>();
    // Beyond this level, the vanilla XP requirement (112 + 9 * (level - 30)) overflows an int.
    private static final int MAX_XP_LEVEL = 30 + (Integer.MAX_VALUE - 112) / 9;

    private record WornItems(Object dimension, List<ItemStack> stacks, List<ItemStack> snapshots, String token) {
        boolean matches(Object currentDimension, List<ItemStack> current) {
            if (dimension != currentDimension) return false;
            for (int i = 0; i < current.size(); i++) {
                if (stacks.get(i) != current.get(i) || !ItemStack.matches(snapshots.get(i), current.get(i))) return false;
            }
            return true;
        }
    }

    static boolean valid(Exchange.Action action) {
        return PlayerToolsActions.valid(action);
    }

    static String permission(Exchange.Action action) {
        return PlayerToolsActions.permission(action);
    }

    static String armorToken(ServerPlayer player) {
        return armorToken(player, worn(player));
    }

    private static List<ItemStack> worn(ServerPlayer player) {
        return ARMOR.stream().map(player::getItemBySlot).toList();
    }

    // Only accessed on the integrated server thread. Match exact live stacks and their saved
    // components, and expose only the opaque token to the host.
    private static synchronized String armorToken(ServerPlayer player, List<ItemStack> stacks) {
        if (stacks.stream().allMatch(ItemStack::isEmpty)) {
            WORN.remove(player);
            return "";
        }
        var dimension = player.level().dimension();
        var mark = WORN.get(player);
        if (mark == null || !mark.matches(dimension, stacks)) {
            mark = new WornItems(dimension, stacks, stacks.stream().map(ItemStack::copy).toList(), UUID.randomUUID().toString());
            WORN.put(player, mark);
        }
        return mark.token();
    }

    // PackClient has already checked the current private session and the command permission.
    static Outcome apply(MinecraftServer server, ServerPlayer player, Exchange.Action action) {
        if (!valid(action) || player.isSpectator()) return Outcome.refused("That player action is unavailable.");
        if ("repair".equals(action.kind())) return repair(player, action);
        if ("experience".equals(action.kind()) && !canAddExperience(player, action))
            return Outcome.refused("That grant would exceed your experience limit.");

        String command = PlayerToolsActions.command(action);
        boolean[] success = {false};
        var source = player.createCommandSourceStack().withCallback((ok, result) -> success[0] = ok);
        server.getCommands().performPrefixedCommand(source, command);
        return success[0] ? Outcome.applied("Applied /" + command + ".") : Outcome.failed("Could not apply /" + command + ".");
    }

    private static boolean canAddExperience(ServerPlayer player, Exchange.Action action) {
        int amount = Integer.parseInt(action.value());
        if ("levels".equals(action.rule())) return (long) player.experienceLevel + amount <= MAX_XP_LEVEL;
        // Near the level limit, a points grant can advance at most one level.
        return player.experienceLevel < MAX_XP_LEVEL && (long) player.totalExperience + amount <= Integer.MAX_VALUE;
    }

    private static Outcome repair(ServerPlayer player, Exchange.Action action) {
        boolean hand = "hand".equals(action.value());
        var stacks = hand ? List.of(player.getMainHandItem()) : worn(player);
        String token = hand ? Enchantments.held(player) : armorToken(player, stacks);
        if (!action.held().equals(token)) return Outcome.refused("Your equipment changed. Nothing repaired.");

        var damaged = stacks.stream().filter(ItemStack::isDamaged).toList();
        if (damaged.isEmpty()) return Outcome.refused(hand ? "Your held item has no damage to repair." : "Your worn equipment has no damage to repair.");
        // Repair in place. Counts, components other than damage and slot ownership stay intact.
        damaged.forEach(stack -> stack.setDamageValue(0));
        player.getInventory().setChanged();
        player.inventoryMenu.broadcastChanges();
        return Outcome.applied(hand ? "Repaired your held item." : "Repaired your worn equipment.");
    }
}
