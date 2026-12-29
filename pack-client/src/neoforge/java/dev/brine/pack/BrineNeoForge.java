package dev.brine.pack;

import net.neoforged.fml.ModList;
import net.minecraft.client.Minecraft;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.client.event.ClientChatEvent;
import net.neoforged.neoforge.client.event.ClientTickEvent;
import net.neoforged.neoforge.client.event.RegisterClientCommandsEvent;
import net.neoforged.neoforge.common.NeoForge;

@Mod(value = "brine", dist = Dist.CLIENT)
public final class BrineNeoForge {
    public BrineNeoForge() {
        var brine = new PackClient(BrineNeoForge::modName);
        NeoForge.EVENT_BUS.addListener((RegisterClientCommandsEvent event) -> brine.register(event.getDispatcher()));
        NeoForge.EVENT_BUS.addListener((ClientChatEvent event) -> {
            if (brine.intercept(event.getMessage())) event.setCanceled(true);
        });
        NeoForge.EVENT_BUS.addListener((ClientTickEvent.Post event) -> brine.tick(Minecraft.getInstance()));
    }

    private static String modName(String namespace) {
        return ModList.get().getModContainerById(namespace)
            .map(container -> container.getModInfo().getDisplayName()).orElse(namespace);
    }
}
