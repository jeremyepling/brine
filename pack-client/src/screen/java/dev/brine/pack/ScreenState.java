package dev.brine.pack;

import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;

final class ScreenState {
    static void overlay(Minecraft client, Component text) { client.gui.setOverlayMessage(text, false); }
    static Object current(Minecraft client) { return client.screen; }
    static boolean open(Minecraft client) { return client.screen != null; }
}
