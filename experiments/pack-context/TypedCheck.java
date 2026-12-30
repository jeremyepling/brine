// Copy to src/main/java/fixture/TypedCheck.java in a disposable NeoForge 1.21.1
// ModDev project and register the typedcheck client mod. Use the current Brine
// jar in ROOT/game/mods, with the authorized Survival baseline in saves/playtest.
// Launch with --quickPlaySingleplayer playtest via Workbench ScriptedClient,
// sharing ROOT/history as BRINE_HISTORY_DIR with experiments/pack-context/host.mjs.
// The fixture edits only its copied world and closes it after the six turns.
// Verify the closed run with python -B scripts/check-pack-context.py ROOT.
package fixture;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.screens.ChatScreen;
import net.minecraft.client.server.IntegratedServer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.component.DataComponents;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.Difficulty;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.component.ItemContainerContents;
import net.minecraft.world.level.GameRules;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.storage.LevelResource;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.client.event.ClientTickEvent;
import net.neoforged.neoforge.common.NeoForge;
import org.lwjgl.glfw.GLFW;

@Mod(value = "typedcheck", dist = Dist.CLIENT)
public final class TypedCheck {
    private static final BlockPos TABLE = new BlockPos(0, 202, 3);
    private static final String NAME = "Brine context source";
    private static final String GRANT_HELD = "give me another stack of what I am holding";
    private static final String RETRY_PREFIX = "[brine] Codex rate limited.";
    private static final Pattern RETRY_NOTICE =
        Pattern.compile(Pattern.quote(RETRY_PREFIX) + " Retrying in ([1-6])s\\.");
    private static final Field OVERLAY_TEXT = guiField("overlayMessageString");
    private static final Field OVERLAY_TICKS = guiField("overlayMessageTime");
    private static final String[] PROMPTS = {
        "what is this",
        "what am I holding",
        "how do I make that block",
        GRANT_HELD, // Switch away immediately after submission.
        GRANT_HELD, // Retry with the original main hand and crosshair.
        "give me 3 of these"
    };

    private final Path history = Path.of(Objects.requireNonNull(System.getenv("BRINE_HISTORY_DIR")));
    private final long started = System.nanoTime();
    private int turn;
    private int warmupTicks;
    private int closingTicks;
    private int retrySeconds;
    private int retrySamples;
    private long firstReplySeen;
    private long submitted;
    private ChatScreen chat;
    private String requestId;
    private boolean setupStarted;
    private boolean checking;
    private volatile boolean setupDone;
    private volatile boolean checked;
    private volatile RuntimeException serverFailure;

    public TypedCheck() {
        NeoForge.EVENT_BUS.addListener((ClientTickEvent.Post event) -> tick());
    }

    private void tick() {
        var client = Minecraft.getInstance();
        var server = client.getSingleplayerServer();
        if (serverFailure != null) throw serverFailure;
        check(System.nanoTime() - started < TimeUnit.MINUTES.toNanos(4), "Timed out waiting for private client");
        if (server == null || client.player == null || client.level == null || !client.isWindowActive()) return;
        check(!server.isPublished(), "Fixture requires private singleplayer");
        var playerId = client.player.getUUID();

        if (!setupStarted && client.screen == null && !client.isPaused()) {
            setupStarted = true;
            client.player.getInventory().selected = 0;
            check(client.gameDirectory.toPath().toAbsolutePath().normalize().equals(history.toAbsolutePath().normalize()
                .getParent().resolve("game")), "Fixture requires BRINE_HISTORY_DIR next to the isolated game");
            check(server.getWorldPath(LevelResource.ROOT).toAbsolutePath().normalize().getParent()
                .equals(history.toAbsolutePath().normalize().getParent().resolve("game/saves")),
                "Unexpected fixture save directory");
            onServer(server, playerId, player -> {
                prepare(player);
                assertInventory(player, -1);
                setupDone = true;
                System.out.println("CONTEXT_INITIAL table=0,202,3 held=minecraft:ender_pearl count=2 swap=minecraft:stick");
            });
            return;
        }
        if (!setupDone) return;
        boolean retryVisible = observeRetry(client);

        if (checking) {
            if (!checked) return;
            System.out.println("CONTEXT_VERIFIED " + (turn + 1) + " " + requestId);
            turn++;
            checking = checked = false;
            requestId = null;
            submitted = 0;
            if (turn == 4) client.player.getInventory().selected = 0;
        }

        if (turn == PROMPTS.length) {
            // Leave time for pending game tasks and journal writes before the normal save.
            if (++closingTicks == 40) {
                onServer(server, playerId, player -> assertInventory(player, PROMPTS.length - 1));
            }
            if (closingTicks == 60) client.stop();
            return;
        }

        if (chat != null) {
            check(client.screen == chat, "Chat focus lost before Enter");
            assertAim(client);
            check(client.player.getMainHandItem().is(Items.ENDER_PEARL), "Expected named pearl at chat submission");
            chat.keyPressed(GLFW.GLFW_KEY_ENTER, 0, 0);
            chat = null;
            submitted = System.nanoTime();
            System.out.println("CONTEXT_SUBMITTED " + (turn + 1) + " @brine " + PROMPTS[turn]);
            if (turn == 3) {
                // The normal client tick sends the changed hotbar slot to the integrated server.
                client.player.getInventory().selected = 1;
                System.out.println("CONTEXT_SWITCHED slot=1");
            }
            return;
        }

        if (submitted != 0) {
            check(System.nanoTime() - submitted < TimeUnit.SECONDS.toNanos(35),
                "Timed out waiting for outcome of turn " + (turn + 1) + " " + PROMPTS[turn]);
            if (client.level.getGameTime() % 4 != 0) return;
            pollOutcome();
            if (requestId == null) return;
            if (turn == 0) {
                check(retrySamples >= 2, "Expected the first turn's retry countdown to decrease above the hotbar");
                if (firstReplySeen == 0) firstReplySeen = System.nanoTime();
                check(System.nanoTime() - firstReplySeen < TimeUnit.MILLISECONDS.toNanos(1500),
                    "The retry overlay did not clear after the first reply");
                if (retryVisible) return;
                System.out.println("CONTEXT_RETRY_CLEARED");
            }
            checking = true;
            int completed = turn;
            onServer(server, playerId, player -> {
                assertInventory(player, completed);
                checked = true;
            });
            return;
        }

        if (client.screen != null || client.isPaused() || ++warmupTicks < 100) return;
        assertAim(client);
        if (!client.player.getMainHandItem().is(Items.ENDER_PEARL)) return;
        chat = new ChatScreen("@brine " + PROMPTS[turn]);
        client.setScreen(chat);
    }

    private boolean observeRetry(Minecraft client) {
        String message;
        try {
            var line = (Component) OVERLAY_TEXT.get(client.gui);
            if (line == null || OVERLAY_TICKS.getInt(client.gui) <= 0) return false;
            message = line.getString();
        } catch (IllegalAccessException error) {
            throw new IllegalStateException("Could not read the 1.21.1 overlay", error);
        }
        if (!message.startsWith(RETRY_PREFIX)) return false;
        check(turn == 0 && submitted != 0, "Retry overlay survived beyond the first request");
        var match = RETRY_NOTICE.matcher(message);
        check(match.matches(), "Unexpected retry overlay text: " + message);
        int seconds = Integer.parseInt(match.group(1));
        if (seconds != retrySeconds) {
            check(retrySeconds == 0 ? seconds == 6 : seconds < retrySeconds, "Retry countdown advanced");
            retrySeconds = seconds;
            retrySamples++;
            System.out.println("CONTEXT_RETRY_SECONDS " + seconds);
        }
        return true;
    }

    // The disposable ModDev client uses Mojang's 1.21.1 field names.
    private static Field guiField(String name) {
        try {
            var field = Gui.class.getDeclaredField(name);
            field.setAccessible(true);
            return field;
        } catch (ReflectiveOperationException error) {
            throw new IllegalStateException("Could not resolve the 1.21.1 overlay field " + name, error);
        }
    }

    private void pollOutcome() {
        try (var files = Files.newDirectoryStream(history, "*-game-*.jsonl")) {
            for (var file : files) {
                String currentId = null;
                int ordinal = -1;
                for (String line : Files.readAllLines(file)) {
                    JsonObject event = JsonParser.parseString(line).getAsJsonObject();
                    String kind = event.get("event").getAsString();
                    if (kind.equals("request") && ++ordinal == turn) {
                        check(event.get("text").getAsString().equals(PROMPTS[turn]), "Unexpected journal prompt");
                        currentId = event.get("id").getAsString();
                    } else if (kind.equals("result") && currentId != null
                        && currentId.equals(event.get("id").getAsString())) {
                        requestId = currentId;
                        return;
                    }
                }
            }
        } catch (IOException ignored) {
            // The first event creates the directory. A bounded deadline detects missing output.
        } catch (com.google.gson.JsonParseException ignored) {
            // A concurrent append can leave the last line incomplete until the next tick.
        }
    }

    private void onServer(IntegratedServer server, UUID playerId, java.util.function.Consumer<ServerPlayer> work) {
        server.execute(() -> {
            try {
                var player = server.getPlayerList().getPlayer(playerId);
                check(player != null && server.getPlayerList().getPlayerCount() == 1, "Expected the private fixture owner");
                work.accept(player);
            } catch (RuntimeException failure) {
                serverFailure = failure;
            }
        });
    }

    private static ItemStack original() {
        var source = new ItemStack(Items.ENDER_PEARL, 2);
        source.set(DataComponents.CUSTOM_NAME, Component.literal(NAME));
        return source;
    }

    private static ItemStack supplies() {
        var box = new ItemStack(Items.BLUE_SHULKER_BOX);
        box.set(DataComponents.CONTAINER, ItemContainerContents.fromItems(List.of(
            ItemStack.EMPTY, new ItemStack(Items.DIAMOND, 4), new ItemStack(Items.TORCH, 17)
        )));
        return box;
    }

    private static void prepare(ServerPlayer player) {
        check(player.level().dimension() == Level.OVERWORLD && player.hasPermissions(2)
            && !player.isCreative() && !player.isSpectator(), "Expected authorized Overworld Survival");
        check(player.blockPosition().closerThan(new BlockPos(0, 201, 0), 4), "Unexpected copied baseline position");
        for (int x = -1; x <= 1; x++) {
            for (int z = 0; z <= 3; z++) {
                player.level().setBlockAndUpdate(new BlockPos(x, 200, z), Blocks.STONE.defaultBlockState());
                for (int y = 201; y <= 203; y++) {
                    player.level().setBlockAndUpdate(new BlockPos(x, y, z), Blocks.AIR.defaultBlockState());
                }
            }
        }
        player.level().setBlockAndUpdate(TABLE, Blocks.CRAFTING_TABLE.defaultBlockState());
        player.connection.teleport(.5, 201, .5, 0, 0);
        var server = player.getServer();
        server.setDifficulty(Difficulty.NORMAL, true);
        server.getGameRules().getRule(GameRules.RULE_NATURAL_REGENERATION).set(false, server);
        player.setHealth(14);
        player.getFoodData().setFoodLevel(13);
        player.getFoodData().setSaturation(3);
        player.setExperienceLevels(7);
        player.setExperiencePoints(5);
        player.totalExperience = 96;
        var inventory = player.getInventory();
        inventory.clearContent();
        inventory.selected = 0;
        inventory.setItem(0, original());
        inventory.setItem(1, new ItemStack(Items.STICK));
        inventory.setItem(11, supplies());
        inventory.setItem(14, new ItemStack(Items.CARROT, 7));
        inventory.setItem(36, new ItemStack(Items.LEATHER_BOOTS));
        inventory.setItem(37, new ItemStack(Items.GOLDEN_LEGGINGS));
        inventory.setItem(38, new ItemStack(Items.CHAINMAIL_CHESTPLATE));
        inventory.setItem(39, new ItemStack(Items.IRON_HELMET));
        inventory.setItem(40, new ItemStack(Items.SHIELD));
        inventory.setChanged();
        player.inventoryMenu.broadcastChanges();
    }

    private static void assertAim(Minecraft client) {
        check(client.hitResult instanceof BlockHitResult hit && hit.getType() == HitResult.Type.BLOCK
            && hit.getBlockPos().equals(TABLE) && client.level.getBlockState(TABLE).is(Blocks.CRAFTING_TABLE),
            "Expected a real crafting-table hit separate from the held pearl");
    }

    private static void assertInventory(ServerPlayer player, int completed) {
        var inventory = player.getInventory();
        check(inventory.selected == (completed == 3 ? 1 : 0), "Unexpected server held slot after turn " + (completed + 1));
        check(player.level().getBlockState(TABLE).is(Blocks.CRAFTING_TABLE), "A turn changed the aimed block");
        for (int slot = 0; slot < inventory.getContainerSize(); slot++) {
            var expected = switch (slot) {
                case 0 -> original();
                case 1 -> new ItemStack(Items.STICK);
                case 2 -> completed >= 4 ? new ItemStack(Items.ENDER_PEARL, 16) : ItemStack.EMPTY;
                case 3 -> completed >= 5 ? new ItemStack(Items.CRAFTING_TABLE, 3) : ItemStack.EMPTY;
                case 11 -> supplies();
                case 14 -> new ItemStack(Items.CARROT, 7);
                case 36 -> new ItemStack(Items.LEATHER_BOOTS);
                case 37 -> new ItemStack(Items.GOLDEN_LEGGINGS);
                case 38 -> new ItemStack(Items.CHAINMAIL_CHESTPLATE);
                case 39 -> new ItemStack(Items.IRON_HELMET);
                case 40 -> new ItemStack(Items.SHIELD);
                default -> ItemStack.EMPTY;
            };
            var stack = inventory.getItem(slot);
            check(ItemStack.matches(stack, expected), "Turn " + (completed + 1) + " slot " + slot
                + " expected " + expected + " but found " + stack);
        }
    }

    private static void check(boolean condition, String message) {
        if (!condition) throw new IllegalStateException(message);
    }
}
