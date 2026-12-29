package dev.worldstudio.pack;

import java.util.regex.Pattern;

final class BrineChat {
    private static final Pattern ADDRESS = Pattern.compile("^@brine(?:$|[\\s,:]+)", Pattern.CASE_INSENSITIVE);

    // A null result is ordinary chat. Only an explicit leading mention is private.
    static String prompt(String message) {
        String text = message.strip();
        var match = ADDRESS.matcher(text);
        if (!match.find()) return null;
        String prompt = text.substring(match.end()).strip();
        return prompt.isEmpty() ? "help" : prompt;
    }
}
