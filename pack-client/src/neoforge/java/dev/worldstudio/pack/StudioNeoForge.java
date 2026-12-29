package dev.worldstudio.pack;

import net.minecraft.client.Minecraft;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.client.event.ClientTickEvent;
import net.neoforged.neoforge.common.NeoForge;

@Mod(value = "worldstudio_menu", dist = Dist.CLIENT)
public final class StudioNeoForge {
    public StudioNeoForge() {
        var studio = new PackClient();
        NeoForge.EVENT_BUS.addListener((ClientTickEvent.Post event) -> studio.tick(Minecraft.getInstance()));
    }
}
