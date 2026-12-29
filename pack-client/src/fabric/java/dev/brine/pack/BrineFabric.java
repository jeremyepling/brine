package dev.brine.pack;

import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.message.v1.ClientSendMessageEvents;

public final class BrineFabric implements ClientModInitializer {
    @Override public void onInitializeClient() {
        var brine = new PackClient(BrineFabric::modName);
        ClientCommandRegistrationCallback.EVENT.register((dispatcher, context) -> brine.register(dispatcher));
        ClientSendMessageEvents.ALLOW_CHAT.register(text -> !brine.intercept(text));
        ClientTickEvents.END_CLIENT_TICK.register(brine::tick);
    }

    private static String modName(String namespace) {
        return FabricLoader.getInstance().getModContainer(namespace)
            .map(container -> container.getMetadata().getName()).orElse(namespace);
    }
}
