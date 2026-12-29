package dev.worldstudio.pack;

import com.mojang.logging.LogUtils;
import java.io.IOException;
import net.minecraft.client.Minecraft;
import net.minecraft.client.server.IntegratedServer;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.item.ItemStack;

final class PackClient {
    private record Session(Exchange exchange, IntegratedServer server, ServerPlayer player, Object dimension) {}
    private volatile Session current;
    private volatile boolean ready;
    private Object world, avatar;
    private Exchange joining;
    private long nextCheck;
    private boolean failed;

    void tick(Minecraft client) {
        var server = client.getSingleplayerServer();
        var player = client.player;
        if (server == null || server.isPublished() || client.level == null || player == null) {
            current = null;
            world = avatar = joining = null;
            ready = false;
            return;
        }
        if (client.level != world || player != avatar) {
            var level = client.level;
            world = level;
            avatar = player;
            current = null;
            nextCheck = 0;
            var dimension = client.level.dimension();
            var id = player.getUUID();
            var exchange = new Exchange(client.gameDirectory.toPath().resolve("worldstudio"));
            joining = exchange;
            server.execute(() -> {
                var owner = server.getPlayerList().getPlayer(id);
                client.execute(() -> {
                    if (joining != exchange || client.player != player || client.level != level ||
                        client.getSingleplayerServer() != server || server.isPublished()) return;
                    joining = null;
                    if (owner == null) avatar = null; // Retry a join whose server player is still being attached.
                    else current = new Session(exchange, server, owner, dimension);
                });
            });
        }
        ready = client.isWindowActive() && !ScreenState.open(client) && !client.isPaused() && player.isAlive();
        var session = current;
        long now = System.currentTimeMillis();
        if (session == null || nextCheck > now) return;
        nextCheck = now + 500;
        try {
            var exchange = session.exchange;
            exchange.publish(new Exchange.Heartbeat(exchange.session, ProcessHandle.current().pid(), now,
                ready, player.isCreative(), player.getScoreboardName()));
            var reply = exchange.poll(now);
            failed = false;
            if (reply == null) return;
            if (reply.items() == null || reply.items().isEmpty()) {
                show(client, reply.message());
            } else {
                server.execute(() -> {
                    String result = supply(session, reply);
                    client.execute(() -> { if (current == session) show(client, result); });
                });
            }
        } catch (IOException | RuntimeException ex) {
            if (!failed) LogUtils.getLogger().warn("Studio could not exchange a local voice message", ex);
            failed = true;
        }
    }

    private static void show(Minecraft client, String text) {
        if (client.player != null) client.player.sendSystemMessage(Component.literal("[Studio] " + text.replace('\u00a7', ' ')));
    }

    // Run only on the integrated server. Validate every item and reserve empty slots before any mutation.
    private String supply(Session session, Exchange.Reply reply) {
        var server = session.server;
        var player = session.player;
        boolean solo = !server.isPublished() && server.getPlayerList().getPlayerCount() == 1;
        boolean same = current == session && server.getPlayerList().getPlayer(player.getUUID()) == player &&
            player.isAlive() && player.level().dimension() == session.dimension;
        if (!session.exchange.mayGive(reply, System.currentTimeMillis(), ready, solo, same,
                player.isCreative(), same && GiveAccess.allowed(server, player)))
            return "Supplies require a focused private Creative game with /give permission.";
        var inventory = player.getInventory();
        var stacks = reply.items().stream().map(StackLookup::resolve).toList();
        for (ItemStack stack : stacks) {
            if (stack.isEmpty() || stack.getCount() > stack.getMaxStackSize() ||
                !stack.isItemEnabled(player.level().enabledFeatures()))
                return "Unknown or unavailable item or invalid stack size. No items given.";
        }
        int[] slots = Exchange.emptySlots(stacks.size(), Inventory.INVENTORY_SIZE, i -> inventory.getItem(i).isEmpty());
        if (slots == null) return "Make room for " + stacks.size() + " empty slots. No items given.";
        if (current != session || !ready) return "Studio session ended. No items given.";
        for (int i = 0; i < slots.length; i++) inventory.setItem(slots[i], stacks.get(i));
        inventory.setChanged();
        player.inventoryMenu.broadcastChanges();
        return "Added " + slots.length + " stacks to your inventory.";
    }
}
