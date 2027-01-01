package dev.brine.pack;

import com.mojang.brigadier.CommandDispatcher;
import com.mojang.brigadier.arguments.StringArgumentType;
import com.mojang.brigadier.builder.LiteralArgumentBuilder;
import com.mojang.brigadier.builder.RequiredArgumentBuilder;
import com.mojang.logging.LogUtils;
import java.io.IOException;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.function.Function;
import java.util.stream.Collectors;
import net.minecraft.client.Minecraft;
import net.minecraft.client.server.IntegratedServer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.component.DataComponents;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.MapItem;
import net.minecraft.world.level.saveddata.maps.MapDecorationTypes;
import net.minecraft.world.level.saveddata.maps.MapItemSavedData;
import net.minecraft.world.level.storage.LevelResource;

final class PackClient {
    private record Session(Exchange exchange, IntegratedServer server, ServerPlayer player, Object dimension,
                           Map<Integer, QuestExchange.Site> sites) {}
    private volatile Session current;
    private volatile boolean ready;
    private Object world, avatar;
    private Exchange joining;
    private QuestBridge guide;
    private long nextCheck;
    private boolean failed;
    private int lockRetries;
    private boolean showingRetry;

    private void retryOverlay(Minecraft client, String notice) {
        if (notice == null && !showingRetry) return;
        ScreenState.overlay(client, notice == null ? Component.empty() : Component.literal(notice));
        showingRetry = notice != null;
    }
    private final Function<String, String> modName;
    private final LiveFocus focus;
    private LiveCatalog catalog;
    private Exchange.TextRequest pending;
    private Object inventoriedDispatcher; // Integrated server thread only.
    private CompletableFuture<Void> writing = CompletableFuture.completedFuture(null);

    PackClient(Function<String, String> modName) {
        this.modName = modName;
        this.focus = new LiveFocus(modName);
        ActivityJournal.maintain();
    }

    private static ActivityJournal.Context context(Minecraft client, Session session) {
        return ActivityJournal.context(client.gameDirectory.toPath(), session.server.getWorldPath(LevelResource.ROOT),
            TravelPlatform.id(client.level.dimension()), client.gameMode == null ? "unknown" : client.gameMode.getPlayerMode().getName());
    }

    // Both loaders register this as a client-only Brigadier command. Never send the text as public chat.
    <S> void register(CommandDispatcher<S> dispatcher) {
        dispatcher.register(LiteralArgumentBuilder.<S>literal("brine")
            .executes(context -> request("help"))
            .then(RequiredArgumentBuilder.<S, String>argument("text", StringArgumentType.greedyString())
                .executes(context -> request(StringArgumentType.getString(context, "text")))));
    }

    // Consume an addressed message even when the local game cannot accept it.
    // It must never fall through to ordinary server chat as a failed request.
    boolean intercept(String message) {
        String prompt = BrineChat.prompt(message);
        if (prompt == null) return false;
        request(prompt);
        return true;
    }

    private int request(String text) {
        var client = Minecraft.getInstance();
        var session = current;
        if (session == null || !client.isWindowActive() || client.getSingleplayerServer() != session.server ||
                client.level != world || client.player != avatar || session.server.isPublished()) {
            show(client, "Use @brine in a focused private singleplayer world.");
            return 0;
        }
        if (text.isBlank() || text.length() > 512) return 0;
        // Chat is still open at command dispatch. Wait for a fresh ready heartbeat.
        if (pending != null) {
            show(client, "Still sending the previous request. Try again shortly.");
            return 0;
        }
        pending = new Exchange.TextRequest(session.exchange.session, UUID.randomUUID(), System.currentTimeMillis(), text, focus.capture(client));
        ActivityJournal.request(pending, context(client, session), session.exchange.canGive, session.exchange.canControl);
        nextCheck = 0;
        return 1;
    }

    void tick(Minecraft client) {
        var server = client.getSingleplayerServer();
        var player = client.player;
        if (server == null || server.isPublished() || client.level == null || player == null) {
            pending = null;
            catalog = null;
            current = null;
            retryOverlay(client, null);
            world = avatar = joining = null;
            guide = null;
            ready = false;
            return;
        }
        if (client.level != world || player != avatar) {
            retryOverlay(client, null);
            var level = client.level;
            world = level;
            avatar = player;
            pending = null;
            catalog = null;
            current = null;
            nextCheck = 0;
            lockRetries = 0;
            var dimension = client.level.dimension();
            var id = player.getUUID();
            var exchange = new Exchange(client.gameDirectory.toPath().resolve("brine"));
            joining = exchange;
            var campaign = QuestBridge.campaign(client, exchange.session);
            guide = QuestBridge.open(campaign, exchange.session);
            server.execute(() -> {
                var owner = server.getPlayerList().getPlayer(id);
                var entered = new Session(exchange, server, owner, dimension, campaign == null ? Map.of() : campaign.sites);
                if (owner != null) {
                    exchange.canGive = canGive(entered);
                    exchange.canControl = canControl(entered);
                    inventoriedDispatcher = null;
                }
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
        if (guide != null) guide.tick(client, now);
        var exchange = session.exchange;
        try {
            if (catalog != null) {
                if (!ready || !exchange.canGive || !Exchange.fresh(catalog.request.time(), now)) catalog = null;
                else if (catalog.scan(client.level)) {
                    sendCatalog(session, catalog.snapshot(System.currentTimeMillis()));
                    catalog = null;
                }
            }
            if (nextCheck > now) return;
            nextCheck = now + 500;
            retryOverlay(client, ready ? exchange.retryNotice(now) : null);
            exchange.publish(new Exchange.Heartbeat(exchange.session, ProcessHandle.current().pid(), now,
                ready, player.isCreative(), exchange.canGive, player.getScoreboardName(), exchange.canControl, context(client, session), ready ? focus.capture(client) : null));
            server.execute(() -> { if (current == session) refresh(session); });
            if (pending != null) {
                var request = pending;
                if (ready && Exchange.fresh(request.time(), now)) {
                    exchange.publish(request);
                } else {
                    var outcome = Outcome.refused("Keep the game focused with chat closed. Try again.");
                    ActivityJournal.result(exchange.session, request.id(), outcome);
                    show(client, outcome.message());
                }
                // Preserve the same nonce and original focus if publication was locked.
                pending = null;
            }
            var stateRequest = exchange.pollPlayer(now, ready);
            if (stateRequest != null) sendPlayer(session, stateRequest);
            if (catalog == null && writing.isDone()) {
                var request = exchange.pollCatalog(now, ready);
                if (request != null) catalog = new LiveCatalog(request, modName);
            }
            var reply = exchange.poll(now);
            failed = false;
            lockRetries = 0;
            if (reply == null) return;
            if (reply.reference() != null && !reply.reference().matches(focus.capture(client))) {
                var result = Outcome.refused("Your reference changed. Nothing given.");
                ActivityJournal.result(exchange.session, reply.journalId(), result);
                show(client, result.message());
            } else if (reply.action() != null && "palette".equals(reply.action().kind())) {
                var result = ready ? PaletteAdvice.describe(reply.action()) : Outcome.refused("Keep the game focused.");
                ActivityJournal.result(exchange.session, reply.journalId(), result);
                show(client, result.message());
            } else if (reply.action() == null && (reply.items() == null || reply.items().isEmpty())) {
                show(client, reply.message());
                ActivityJournal.result(exchange.session, reply.journalId(), new Outcome("replied", reply.message()));
            } else {
                server.execute(() -> {
                    var result = apply(session, reply);
                    ActivityJournal.result(exchange.session, reply.journalId(), result);
                    client.execute(() -> { if (current == session) show(client, result.message()); });
                });
            }
        } catch (IOException | RuntimeException ex) {
            if (ex instanceof java.nio.file.FileSystemException && lockRetries < 4) {
                long delay = ex instanceof java.nio.file.FileAlreadyExistsException ? 250L : (25L << lockRetries);
                lockRetries++;
                nextCheck = System.currentTimeMillis() + delay;
                return;
            }
            if (pending != null) {
                var result = Outcome.refused("Could not send the request. Check the local Brine files and try again.");
                ActivityJournal.result(exchange.session, pending.id(), result);
                pending = null;
                show(client, result.message());
            }
            if (!failed) LogUtils.getLogger().warn("Brine could not exchange a local voice message", ex);
            failed = true;
        }
    }

    private void sendPlayer(Session session, Exchange.CatalogRequest request) {
        CompletableFuture.supplyAsync(() -> {
            if (current != session || !ready || !privatePlayer(session)) return null;
            return new Exchange.PlayerReply(session.exchange.session, request.id(), System.currentTimeMillis(),
                PlayerSnapshot.capture(session.player));
        }, session.server).thenAcceptAsync(result -> {
            if (result == null || current != session || !ready) return;
            try {
                session.exchange.publish(result);
            } catch (IOException ex) {
                LogUtils.getLogger().warn("Could not publish brine player context", ex);
            }
        }).exceptionally(ex -> {
            LogUtils.getLogger().warn("Could not collect brine player context", ex);
            return null;
        });
    }

    private void sendCatalog(Session session, Exchange.Catalog items) {
        var exchange = session.exchange;
        writing = CompletableFuture.supplyAsync(() -> {
            if (current != session || !ready || !canGive(session)) return null;
            var player = session.player;
            var hand = player.getMainHandItem();
            return new Exchange.Catalog(items.session(), items.id(), items.time(), items.items(),
                Enchantments.entries(player), Enchantments.held(player), hand.isEmpty() ? "" : hand.getHoverName().getString(),
                PlayerTools.armorToken(player));
        }, session.server).thenAcceptAsync(result -> {
            if (result == null || current != session || !ready || !exchange.canGive) return;
            try {
                exchange.publish(result);
            } catch (IOException ex) {
                LogUtils.getLogger().warn("Could not write Brine item catalog", ex);
            }
        }).exceptionally(ex -> {
            LogUtils.getLogger().warn("Could not collect Brine item catalog", ex);
            return null;
        });
    }

    private void refresh(Session session) {
        var exchange = session.exchange;
        boolean give = canGive(session), control = canControl(session);
        boolean changed = exchange.canGive != give || exchange.canControl != control;
        exchange.canGive = give;
        exchange.canControl = control;
        var server = session.server;
        if (!privatePlayer(session) || !changed && inventoriedDispatcher == server.getCommands()) return;
        inventoriedDispatcher = server.getCommands();
        try {
            var inventory = new Exchange.CommandInventory(exchange.session, UUID.randomUUID(), System.currentTimeMillis(),
                GiveAccess.visible(server, session.player), RuleNames.available(server));
            CompletableFuture.runAsync(() -> {
                if (current != session) return;
                try {
                    exchange.publish(inventory);
                } catch (IOException ex) {
                    LogUtils.getLogger().warn("Could not write Brine command list", ex);
                }
            });
        } catch (RuntimeException ex) {
            LogUtils.getLogger().warn("Could not collect Brine command list", ex);
        }
    }

    private static void show(Minecraft client, String text) {
        if (client.player != null) client.player.sendSystemMessage(Component.literal("[brine] " + text.replace('\u00a7', ' ')));
    }

    // Called only on the integrated server. Neither the host nor the client can grant permission.
    private static boolean privatePlayer(Session session) {
        var server = session.server;
        var player = session.player;
        boolean solo = !server.isPublished() && server.getPlayerList().getPlayerCount() == 1;
        boolean same = server.getPlayerList().getPlayer(player.getUUID()) == player &&
            player.isAlive() && player.level().dimension() == session.dimension;
        return solo && same;
    }

    private static boolean allowed(Session session, String command) {
        return privatePlayer(session) && session.server.getWorldData().isAllowCommands() &&
            GiveAccess.allowed(session.server, session.player, command);
    }

    private static boolean canGive(Session session) {
        return allowed(session, "give") && !session.player.isSpectator();
    }

    private static boolean canControl(Session session) {
        return allowed(session, "gamemode") || allowed(session, "weather") || allowed(session, "time") ||
            allowed(session, "gamerule") || allowed(session, "difficulty") || allowed(session, "teleport") ||
            allowed(session, "locate") || allowed(session, "experience") || allowed(session, "effect") || allowed(session, "item");
    }

    private Outcome apply(Session session, Exchange.Reply reply) {
        var action = reply.action();
        if (action == null) return supply(session, reply);
        if ("quest_map".equals(action.kind())) return questMap(session, reply);
        if ("recipe".equals(action.kind())) {
            if (current != session || !ready || !Exchange.fresh(reply.time(), System.currentTimeMillis()) ||
                !privatePlayer(session)) return Outcome.refused("Your game changed. Try again.");
            return CraftingAdvice.describe(session.server, action.value());
        }
        if ("enchant".equals(action.kind())) return enchant(session, reply);
        boolean travel = Travel.valid(action);
        if (travel || PlayerTools.valid(action)) {
            String permission = travel ? Travel.permission(action) : PlayerTools.permission(action);
            if (current != session || !ready || !Exchange.fresh(reply.time(), System.currentTimeMillis()) ||
                !privatePlayer(session)) return Outcome.refused("Your game changed. Try again in a focused private world.");
            if (permission != null && !allowed(session, permission))
                return Outcome.refused("This request needs /" + permission + " permission in this world.");
            if (!travel && session.player.isSpectator()) return Outcome.refused("Leave Spectator mode first.");
            try {
                return travel ? Travel.apply(session.server, session.player, action,
                    () -> current == session && ready && Exchange.fresh(reply.time(), System.currentTimeMillis()) &&
                        (permission == null ? privatePlayer(session) : allowed(session, permission)))
                    : PlayerTools.apply(session.server, session.player, action);
            } catch (RuntimeException ex) {
                LogUtils.getLogger().warn("Could not finish Brine player action {}", action.kind(), ex);
                return new Outcome("unconfirmed", "I could not verify the result. Check your game before trying again.");
            }
        }
        String command = Controls.command(action, RuleNames.MODERN);
        if (command == null || current != session || !ready || !Exchange.fresh(reply.time(), System.currentTimeMillis()) ||
                !allowed(session, action.kind())) return Outcome.refused("This control needs permission in a focused private game.");
        // Parse through the active dispatcher as this player. Never elevate or use the console.
        boolean[] success = {false};
        var source = session.player.createCommandSourceStack().withCallback((ok, result) -> success[0] = ok);
        session.server.getCommands().performPrefixedCommand(source, command);
        return success[0] ? Outcome.applied("Applied /" + command + ".") : Outcome.failed("Could not apply /" + command + ". Check permissions and current settings.");
    }

    private Outcome enchant(Session session, Exchange.Reply reply) {
        var action = reply.action();
        var player = session.player;
        if (!deliverable(session, reply) || !allowed(session, "enchant") || !action.held().equals(Enchantments.held(player)))
            return Outcome.refused("Your held item, session or permissions changed. Nothing enchanted.");
        var copy = player.getMainHandItem().copy();
        if (!Enchantments.apply(player, copy, action.enchants()))
            return Outcome.refused("Unsupported or conflicting enchantments. Nothing enchanted.");
        if (!deliverable(session, reply) || !allowed(session, "enchant") || !action.held().equals(Enchantments.held(player)))
            return Outcome.refused("Your held item, session or permissions changed. Nothing enchanted.");
        player.setItemInHand(InteractionHand.MAIN_HAND, copy);
        player.getInventory().setChanged();
        player.inventoryMenu.broadcastChanges();
        return Outcome.applied("Enchanted " + copy.getHoverName().getString() + ".");
    }

    private boolean deliverable(Session session, Exchange.Reply reply) {
        return current == session && session.exchange.mayGive(reply, System.currentTimeMillis(), ready, canGive(session));
    }

    // Validate every item and reserve empty slots before any mutation.
    private Outcome questMap(Session session, Exchange.Reply reply) {
        var site = session.sites.get(Integer.parseInt(reply.action().value()));
        var player = session.player;
        var level = session.server.overworld();
        if (site == null || player.level() != level)
            return Outcome.refused("Choose a Riverside waypoint in the Overworld.");
        var inventory = player.getInventory();
        int[] slots = Exchange.emptySlots(1, Inventory.INVENTORY_SIZE, i -> inventory.getItem(i).isEmpty());
        if (slots == null) return Outcome.refused("Free one inventory slot for the quest map.");
        var xyz = site.waypointXYZ();
        var target = new BlockPos(xyz.get(0), xyz.get(1), xyz.get(2));
        if (!level.getWorldBorder().isWithinBounds(target) || !deliverable(session, reply))
            return Outcome.refused("Check the waypoint, game focus and /give permission. No map added.");
        // Creating a map allocates world data. All checks precede that call.
        // Vanilla reveals terrain as the player travels, without scanning remote chunks.
        var map = MapItem.create(level, target.getX(), target.getZ(), (byte) 2, true, true);
        MapItemSavedData.addTargetDecoration(map, target, "brine_target", MapDecorationTypes.RED_X);
        map.set(DataComponents.CUSTOM_NAME, Component.literal(site.name()));
        inventory.setItem(slots[0], map);
        inventory.setChanged();
        player.inventoryMenu.broadcastChanges();
        return Outcome.applied("Added a map to " + site.name() + " at " + xyz + ". Hold it to see the red X.");
    }

    private Outcome supply(Session session, Exchange.Reply reply) {
        if (!deliverable(session, reply))
            return Outcome.refused("Supplies require a focused private game, /give permission and a non-spectator player.");
        var player = session.player;
        var inventory = player.getInventory();
        var stacks = reply.items().stream().map(StackLookup::resolve).toList();
        for (int i = 0; i < stacks.size(); i++) {
            ItemStack stack = stacks.get(i);
            if (stack.isEmpty() || !reply.items().get(i).fits(stack.getMaxStackSize()) ||
                !stack.isItemEnabled(player.level().enabledFeatures()))
                return Outcome.refused("Unknown or unavailable item or invalid stack size. No items given.");
            var enchants = reply.items().get(i).enchants();
            if (enchants != null && (!allowed(session, "enchant") || !Enchantments.apply(player, stack, enchants)))
                return Outcome.refused("Unsupported or conflicting enchantments, or missing permission. No items given.");
        }
        int[] slots = Exchange.emptySlots(stacks.size(), Inventory.INVENTORY_SIZE, i -> inventory.getItem(i).isEmpty());
        if (slots == null) return Outcome.refused("Make room for " + stacks.size() + " empty slots. No items given.");
        var names = stacks.stream().map(stack -> stack.getCount() + " " + stack.getHoverName().getString())
            .collect(Collectors.joining(", "));
        if (!deliverable(session, reply)) return Outcome.refused("Your session or permissions changed. No items given.");
        if (!LiveFocus.current(player, reply.reference())) return Outcome.refused("Your reference changed. Nothing given.");
        for (int i = 0; i < slots.length; i++) inventory.setItem(slots[i], stacks.get(i));
        inventory.setChanged();
        player.inventoryMenu.broadcastChanges();
        return Outcome.applied("Added " + names + ".");
    }
}
