package dev.brine.pack;

import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;

final class ScreenState {
    static void overlay(Minecraft client, Component text) { client.gui.hud.setOverlayMessage(text, false); }
    static boolean open(Minecraft client) { return client.gui.screen() != null; }
}
