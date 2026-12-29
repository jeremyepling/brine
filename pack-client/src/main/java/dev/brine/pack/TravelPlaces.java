package dev.brine.pack;

import com.google.gson.Gson;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.stream.Collectors;

// Integrated server thread only. Reopen for each request so no state survives a player or save change.
record TravelPlaces(Map<String, Spot> places, Spot back) {
    private static final Gson JSON = new Gson();
    private static final int LIMIT = 32;

    record Spot(String dimension, Double x, Double y, Double z) {
        Spot {
            if (dimension == null || dimension.length() > 256 || !dimension.matches("[a-z0-9_.-]+:[a-z0-9_./-]+") ||
                    x == null || y == null || z == null || !(Math.abs(x) < 30_000_000) ||
                    !(Math.abs(z) < 30_000_000) || !(Math.abs(y) < 20_000_000))
                throw new IllegalArgumentException("Invalid saved position.");
        }

        String display() {
            return (int) Math.floor(x) + ", " + (int) Math.floor(y) + ", " + (int) Math.floor(z) + " in " + dimension;
        }
    }

    TravelPlaces {
        if (places == null || places.size() > LIMIT || !places.keySet().stream().allMatch(TravelActions::name))
            throw new IllegalArgumentException("Invalid saved places.");
        places = Map.copyOf(places);
    }

    private static TravelPlaces read(Path file) throws IOException {
        if (Files.notExists(file, LinkOption.NOFOLLOW_LINKS)) return new TravelPlaces(Map.of(), null);
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || Files.size(file) > 32_768)
            throw new IOException("Invalid places file.");
        try {
            var saved = JSON.fromJson(Files.readString(file), TravelPlaces.class);
            if (saved == null) throw new IOException("Empty places file.");
            return saved;
        } catch (RuntimeException ex) {
            throw new IOException("Could not read places.", ex);
        }
    }

    private void write(Path file) throws IOException {
        var tmp = Files.createTempFile(file.getParent(), "brine-places-", ".tmp");
        try {
            Files.writeString(tmp, JSON.toJson(this));
            Files.move(tmp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    static Outcome apply(Path world, UUID owner, Exchange.Action action, Spot here, Predicate<Spot> move) throws IOException {
        Path file = world.resolve("brine-places-" + owner + ".json");
        // Read through to the old save until the first successful write. Leave the original intact.
        var saved = read(Files.notExists(file, LinkOption.NOFOLLOW_LINKS)
            ? world.resolve("worldstudio-places-" + owner + ".json") : file);
        var places = new TreeMap<>(saved.places);
        String name = action.value();
        switch (action.kind()) {
            case "places":
                return Outcome.answered(places.isEmpty() ? "No places saved in this world." : places.entrySet().stream()
                    .map(e -> e.getKey() + " at " + e.getValue().display()).collect(Collectors.joining("\n")));
            case "mark":
                if (places.size() == LIMIT && !places.containsKey(name))
                    return Outcome.refused("Forget a place first. You can save up to " + LIMIT + " in this world.");
                var replaced = places.put(name, here);
                new TravelPlaces(places, saved.back).write(file);
                return Outcome.applied((replaced == null ? "Remembered " : "Updated ") + name + " at " + here.display() + ".");
            case "forget":
                if (places.remove(name) == null) return Outcome.refused("No saved place named " + name + ".");
                new TravelPlaces(places, saved.back).write(file);
                return Outcome.applied("Forgot " + name + ".");
            case "travel", "back":
                boolean returning = action.kind().equals("back");
                Spot destination = returning ? saved.back : places.get(name);
                if (destination == null) return Outcome.refused(returning ? "No previous trip to return from." : "No saved place named " + name + ".");
                if (!here.dimension.equals(destination.dimension)) return Outcome.refused("Travel from " + destination.dimension + " to use this place.");
                if (here.equals(destination)) return Outcome.refused("You are already there.");
                if (!move.test(destination)) return Outcome.refused("Travel stopped. Check for a safe landing, dismount and keep the game focused.");
                String result = (returning ? "Returned to " : "Traveled to " + name + " at ") + destination.display() + ".";
                try {
                    new TravelPlaces(places, here).write(file);
                } catch (IOException ex) {
                    return new Outcome("partial", result + " Could not save the return point.");
                }
                return Outcome.applied(result);
            default:
                throw new IllegalArgumentException("Unknown place action.");
        }
    }
}
