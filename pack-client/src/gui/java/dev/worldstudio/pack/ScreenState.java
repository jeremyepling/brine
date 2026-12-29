package dev.worldstudio.pack;

import net.minecraft.client.Minecraft;

final class ScreenState {
    static boolean open(Minecraft client) { return client.gui.screen() != null; }
}
