package dev.worldstudio.pack;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class BrineChatTest {
    @Test void onlyConsumeAnExplicitLeadingAddress() {
        assertEquals("help", BrineChat.prompt("@brine"));
        assertEquals("take me home", BrineChat.prompt("  @brine take me home  "));
        assertEquals("Mark this as Base", BrineChat.prompt("@BRINE, Mark this as Base"));
        assertEquals("where am I?", BrineChat.prompt("@Brine:where am I?"));
        for (String text : new String[]{"@briney hi", "@brine_123","tell @brine hello", "brine", "@minecraft", "hi"})
            assertNull(BrineChat.prompt(text));
    }
}
