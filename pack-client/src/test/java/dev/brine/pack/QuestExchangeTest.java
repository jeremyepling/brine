package dev.brine.pack;

import com.google.gson.JsonParser;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

class QuestExchangeTest {
    @TempDir Path root;
    static final String MANUAL = "5DC2538000010100", RECORD = "5DC2538900000100";
    static final String JSON = """
        {"schemaVersion":1,"pack":"riverside","quests":[
          {"ftbId":"5DC2538000010100","taskId":"5DC2538000010101","completion":"checkmark"},
          {"ftbId":"5DC2538900000100","taskId":"5DC2538900000101","completion":"advancement"}]}
        """;
    private QuestExchange open() throws IOException {
        return new QuestExchange(root, Files.writeString(root.resolve("guide.json"), JSON), "joined");
    }
    private Path path(String name) { return root.resolve("brine/quests/" + name + ".json"); }
    private QuestExchange.State state(List<String> pinned, List<String> done) {
        return new QuestExchange.State("riverside", "Riverside", "joined", "player", null, pinned, done, done, done);
    }
    private void request(String action, String id, String nonce) throws IOException {
        Files.writeString(path("request"), """
            {"session":"joined","world":"Riverside","pack":"riverside","action":"%s","id":"%s","nonce":"%s"}
            """.formatted(action, id, nonce));
    }
    private void ack(String nonce, boolean ok) throws IOException {
        var msg = JsonParser.parseString(Files.readString(path("ack"))).getAsJsonObject();
        assertEquals(nonce, msg.get("nonce").getAsString());
        assertEquals(ok, msg.get("ok").getAsBoolean());
    }
    @Test void neverCompletesAdvancementsOrAcceptsUnscopedMessages() throws IOException {
        var files = open();
        for (String change : List.of("joined", "Riverside", "riverside", "complete", MANUAL)) {
            request("complete", MANUAL, "bad");
            Files.writeString(path("request"), Files.readString(path("request")).replace(change, "other"));
            files.poll(state(List.of(), List.of()), 1, (q,a) -> fail());
            ack("bad", false);
        }
        request("complete", RECORD, "record");
        files.poll(state(List.of(), List.of()), 2, (q,a) -> fail());
        ack("record", false);
        assertFalse(Files.exists(path("request")));
        assertTrue(JsonParser.parseString(Files.readString(path("state"))).getAsJsonObject().get("viewed").isJsonNull());
    }
    @Test void onlyConfirmsAfterObservationAndNeverReplays() throws IOException {
        var files = open();
        var empty = state(List.of(), List.of());
        var pinned = state(List.of(MANUAL), List.of());
        var calls = new AtomicInteger();
        request("pin", MANUAL, "pin1");
        files.poll(empty, 1, (q,a) -> calls.incrementAndGet());
        files.poll(empty, 2, (q,a) -> fail());
        assertFalse(Files.exists(path("ack")));
        files.poll(pinned, 3, (q,a) -> fail());
        ack("pin1", true);
        assertEquals(1, calls.get());
        request("pin", MANUAL, "pin1");
        files.poll(empty, 4, (q,a) -> fail());
        ack("pin1", true);
        request("unpin", MANUAL, "unpin1");
        files.poll(empty, 5, (q,a) -> fail());
        ack("unpin1", true);
        request("complete", MANUAL, "complete1");
        files.poll(empty, 6, (q,a) -> assertEquals("5DC2538000010101", q.taskId()));
        files.poll(state(List.of(), List.of(MANUAL)), 8, (q,a) -> fail());
        ack("complete1", true);
        request("pin", RECORD, "noReply");
        files.poll(empty, 9, (q,a) -> calls.incrementAndGet());
        files.poll(empty, 8100, (q,a) -> fail());
        ack("noReply", false);
        assertEquals(2, calls.get());
    }
}
