package dev.brine.pack;

import com.mojang.logging.LogUtils;
import java.io.IOException;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HexFormat;
import java.util.UUID;
import net.minecraft.client.Minecraft;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.storage.LevelResource;

/** Optional FTB Quests client adapter. Only the Minecraft client thread reads the quest model. */
final class QuestBridge {
    private static final String FTB = "dev.ftb.mods.ftbquests.";
    private final QuestExchange files;
    private final String session;
    private final Class<?> file = Class.forName(FTB + "client.ClientQuestFile");
    private final Class<?> quest = Class.forName(FTB + "quest.Quest");
    private final Class<?> progress = Class.forName(FTB + "quest.TeamData");
    private final Class<?> target = Class.forName(FTB + "quest.QuestObject");
    private final Class<?> checkmark = Class.forName(FTB + "quest.task.CheckmarkTask");
    private final Method find = file.getMethod("getQuest", long.class);
    private final Method started = progress.getMethod("isStarted", target);
    private final Method done = progress.getMethod("isCompleted", target);
    private final Method pins = progress.getMethod("isQuestPinned", Player.class, long.class);
    private final Method rewards = quest.getMethod("getRewards");
    private final Method claimed = progress.getMethod("isRewardClaimed", UUID.class, Class.forName(FTB + "quest.reward.Reward"));
    private final Method id = Class.forName(FTB + "quest.QuestObjectBase").getMethod("getId");
    private final Method send = Class.forName("dev.architectury.networking.NetworkManager")
        .getMethod("sendToServer", CustomPacketPayload.class);
    private long next;
    private boolean warned;

    private QuestBridge(QuestExchange exchange, UUID token) throws ReflectiveOperationException {
        session = token.toString();
        files = exchange;
    }

    static QuestExchange campaign(Minecraft client, UUID token) {
        var server = client.getSingleplayerServer();
        if (server == null || server.isPublished()) return null;
        Path world = server.getWorldPath(LevelResource.ROOT).normalize().getFileName();
        if (world == null || !QuestExchange.WORLD.equals(world.toString())) return null;
        Path root = client.gameDirectory.toPath();
        Path campaign = root.resolve("config/brine/knowledge/riverside.json");
        if (!Files.isRegularFile(campaign)) return null;
        try {
            return new QuestExchange(root, campaign, token.toString());
        } catch (IOException | RuntimeException error) {
            LogUtils.getLogger().warn("Brine campaign unavailable for this session", error);
            return null;
        }
    }

    static QuestBridge open(QuestExchange exchange, UUID token) {
        if (exchange == null) return null;
        try {
            return new QuestBridge(exchange, token);
        } catch (ReflectiveOperationException | RuntimeException | LinkageError error) {
            LogUtils.getLogger().warn("Brine quest integration unavailable for this session", error);
            return null;
        }
    }

    private String viewed(Minecraft client) throws ReflectiveOperationException {
        Object screen = ScreenState.current(client);
        if (screen == null) return null;
        Object gui;
        try {
            gui = screen.getClass().getMethod("getGui").invoke(screen);
        } catch (NoSuchMethodException ignored) {
            return null;
        }
        if (gui == null || !gui.getClass().getName().equals(FTB + "client.gui.quests.QuestScreen")) return null;
        Object open = gui.getClass().getMethod("getViewedQuest").invoke(gui);
        if (open == null) return null;
        String hex = HexFormat.of().withUpperCase().toHexDigits((long) id.invoke(open));
        return files.quests.containsKey(hex) ? hex : null;
    }

    void tick(Minecraft client, long now) {
        if (now < next) return;
        next = now + 250;
        try {
            if (!(boolean) file.getMethod("exists").invoke(null)) return;
            Object book = file.getMethod("getInstance").invoke(null);
            Object team = file.getField("selfTeamData").get(book);
            if (team == null) return;
            var player = client.player;
            var state = new QuestExchange.State(QuestExchange.PACK, QuestExchange.WORLD, session,
                player.getUUID().toString(), viewed(client), new ArrayList<>(), new ArrayList<>(),
                new ArrayList<>(), new ArrayList<>());
            for (String key : files.quests.keySet()) {
                long value = Long.parseUnsignedLong(key, 16);
                Object q = find.invoke(book, value);
                if (q == null) return; // Don't publish a partial campaign as a reset.
                if ((boolean) pins.invoke(team, player, value)) state.pinned().add(key);
                if ((boolean) started.invoke(team, q)) state.started().add(key);
                if (!(boolean) done.invoke(team, q)) continue;
                state.completed().add(key);
                for (Object reward : (Collection<?>) rewards.invoke(q)) {
                    if (!(boolean) claimed.invoke(team, player.getUUID(), reward)) {
                        state.unclaimed().add(key);
                        break;
                    }
                }
            }
            files.poll(state, now, (definition, action) -> {
                var server = client.getSingleplayerServer();
                if (server == null || server.isPublished() || client.player != player ||
                        (boolean) progress.getMethod("isLocked").invoke(team))
                    throw new IllegalStateException("Quest state changed");
                long value = Long.parseUnsignedLong(definition.ftbId(), 16);
                String message = "TogglePinnedMessage";
                if ("complete".equals(action)) {
                    Object q = find.invoke(book, value);
                    Collection<?> tasks = (Collection<?>) quest.getMethod("getTasks").invoke(q);
                    if (tasks.size() != 1) throw new IllegalStateException("Expected one checkmark task");
                    Object task = tasks.iterator().next();
                    value = Long.parseUnsignedLong(definition.taskId(), 16);
                    if (task.getClass() != checkmark || (long) id.invoke(task) != value)
                        throw new IllegalStateException("Not a manual task");
                    message = "SubmitTaskMessage";
                }
                // Exactly the client packets FTB uses. Wait for the server's response before acknowledging.
                send.invoke(null, Class.forName(FTB + "net." + message).getConstructor(long.class).newInstance(value));
            });
            warned = false;
        } catch (IOException | ReflectiveOperationException | RuntimeException | LinkageError error) {
            if (!warned) LogUtils.getLogger().warn("Brine could not refresh quest progress", error);
            warned = true;
            next = now + 3000;
        }
    }
}
