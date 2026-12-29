package dev.worldstudio.pack;

import net.neoforged.fml.ModList;
import net.minecraft.client.Minecraft;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.client.event.ClientChatEvent;
import net.neoforged.neoforge.client.event.ClientTickEvent;
import net.neoforged.neoforge.client.event.RegisterClientCommandsEvent;
import net.neoforged.neoforge.common.NeoForge;

@Mod(value = "worldstudio_menu", dist = Dist.CLIENT)
public final class StudioNeoForge {
    public StudioNeoForge() {
        var studio = new PackClient(StudioNeoForge::modName);
        NeoForge.EVENT_BUS.addListener((RegisterClientCommandsEvent event) -> studio.register(event.getDispatcher()));
        NeoForge.EVENT_BUS.addListener((ClientChatEvent event) -> {
            if (studio.intercept(event.getMessage())) event.setCanceled(true);
        });
        NeoForge.EVENT_BUS.addListener((ClientTickEvent.Post event) -> studio.tick(Minecraft.getInstance()));
    }

    private static String modName(String namespace) {
        return ModList.get().getModContainerById(namespace)
            .map(container -> container.getModInfo().getDisplayName()).orElse(namespace);
    }
}
