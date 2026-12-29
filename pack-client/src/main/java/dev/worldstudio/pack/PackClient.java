package dev.worldstudio.pack;

import com.mojang.logging.LogUtils;
import java.io.IOException;
import java.util.concurrent.CompletableFuture;
import java.util.function.Function;
import java.util.stream.Collectors;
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
    private final Function<String, String> modName;
    private LiveCatalog catalog;
    private CompletableFuture<Void> writing = CompletableFuture.completedFuture(null);

    PackClient(Function<String, String> modName) { this.modName = modName; }

    void tick(Minecraft client) {
        var server = client.getSingleplayerServer();
        var player = client.player;
        if (server == null || server.isPublished() || client.level == null || player == null) {
            catalog = null;
            current = null;
            world = avatar = joining = null;
            ready = false;
            return;
        }
        if (client.level != world || player != avatar) {
            var level = client.level;
            world = level;
            avatar = player;
            catalog = null;
            current = null;
            nextCheck = 0;
            var dimension = client.level.dimension();
            var id = player.getUUID();
            var exchange = new Exchange(client.gameDirectory.toPath().resolve("worldstudio"));
            joining = exchange;
            server.execute(() -> {
                var owner = server.getPlayerList().getPlayer(id);
                var entered = new Session(exchange, server, owner, dimension);
                if (owner != null) exchange.canGive = canGive(entered);
                client.execute(() -> {
                    if (joining != exchange || client.player != player || client.level != level ||
                        client.getSingleplayerServer() != server || server.isPublished()) return;
                    joining = null;
                    if (owner == null) avatar = null; // Retry a join whose server player is still being attached.
                    else current = entered;
                });
            });
        }
        ready = client.isWindowActive() && !ScreenState.open(client) && !client.isPaused() && player.isAlive();
        var session = current;
        long now = System.currentTimeMillis();
        if (session == null) return;
        try {
            var exchange = session.exchange;
            if (catalog != null) {
                if (!ready || !exchange.canGive || !Exchange.fresh(catalog.request.time(), now)) catalog = null;
                else if (catalog.scan(client.level)) {
                    var result = catalog.snapshot(System.currentTimeMillis());
                    catalog = null;
                    writing = CompletableFuture.runAsync(() -> {
                        if (current != session || !ready || !exchange.canGive) return;
                        try {
                            exchange.publish(result);
                        } catch (IOException | RuntimeException ex) {
                            LogUtils.getLogger().warn("Could not write Studio item catalog", ex);
                        }
                    });
                }
            }
            if (nextCheck > now) return;
            nextCheck = now + 500;
            exchange.publish(new Exchange.Heartbeat(exchange.session, ProcessHandle.current().pid(), now,
                ready, player.isCreative(), exchange.canGive, player.getScoreboardName()));
            server.execute(() -> { if (current == session) exchange.canGive = canGive(session); });
            if (catalog == null && writing.isDone()) {
                var request = exchange.pollCatalog(now, ready);
                if (request != null) catalog = new LiveCatalog(request, modName);
            }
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

    // Called only on the integrated server. Neither the host nor the client can grant permission.
    private static boolean canGive(Session session) {
        var server = session.server;
        var player = session.player;
        boolean solo = !server.isPublished() && server.getPlayerList().getPlayerCount() == 1;
        boolean same = server.getPlayerList().getPlayer(player.getUUID()) == player &&
            player.isAlive() && player.level().dimension() == session.dimension;
        return Exchange.authorized(solo, same, player.isSpectator(), same && GiveAccess.allowed(server, player));
    }

    private boolean deliverable(Session session, Exchange.Reply reply) {
        return current == session && session.exchange.mayGive(reply, System.currentTimeMillis(), ready, canGive(session));
    }

    // Validate every item and reserve empty slots before any mutation.
    private String supply(Session session, Exchange.Reply reply) {
        if (!deliverable(session, reply))
            return "Supplies require a focused private game, /give permission and a non-spectator player.";
        var player = session.player;
        var inventory = player.getInventory();
        var stacks = reply.items().stream().map(StackLookup::resolve).toList();
        for (int i = 0; i < stacks.size(); i++) {
            ItemStack stack = stacks.get(i);
            if (stack.isEmpty() || !reply.items().get(i).fits(stack.getMaxStackSize()) ||
                !stack.isItemEnabled(player.level().enabledFeatures()))
                return "Unknown or unavailable item or invalid stack size. No items given.";
        }
        int[] slots = Exchange.emptySlots(stacks.size(), Inventory.INVENTORY_SIZE, i -> inventory.getItem(i).isEmpty());
        if (slots == null) return "Make room for " + stacks.size() + " empty slots. No items given.";
        var names = stacks.stream().map(stack -> stack.getCount() + " " + stack.getHoverName().getString())
            .collect(Collectors.joining(", "));
        if (!deliverable(session, reply)) return "Studio session or permissions changed. No items given.";
        for (int i = 0; i < slots.length; i++) inventory.setItem(slots[i], stacks.get(i));
        inventory.setChanged();
        player.inventoryMenu.broadcastChanges();
        return "Added " + names + ".";
    }
}
