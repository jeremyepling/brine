package dev.brine.pack;

import java.io.IOException;
import java.nio.file.AccessDeniedException;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class MailboxTest {
    @Test void busySnapshotRetriesOnlyUntilPublished() throws IOException {
        var calls = new AtomicInteger();
        Exchange.replace(() -> {
            if (calls.incrementAndGet() < 3) throw new AccessDeniedException("catalog");
        }, true);
        assertEquals(3, calls.get());
    }

    @Test void sharingViolationAndUnreadRequest(@org.junit.jupiter.api.io.TempDir java.nio.file.Path dir) throws IOException {
        var calls = new AtomicInteger();
        Exchange.replace(() -> {
            if (calls.incrementAndGet() == 1) throw new java.nio.file.FileSystemException("snapshot");
        }, true);
        assertEquals(2, calls.get());
        var box = new Exchange(dir);
        var first = new Exchange.TextRequest(box.session, java.util.UUID.randomUUID(), System.currentTimeMillis(), "first");
        box.publish(first);
        var second = new Exchange.TextRequest(box.session, java.util.UUID.randomUUID(), first.time(), "second");
        assertThrows(java.nio.file.FileAlreadyExistsException.class, () -> box.publish(second));
        var slot = dir.resolve("text-request.json");
        assertTrue(java.nio.file.Files.readString(slot).contains(first.id().toString()));
        java.nio.file.Files.delete(slot);
        box.publish(second);
    }

    @Test void neverSleepOnRenderThreadOrRetryOtherErrors() {
        var attempts = new AtomicInteger();
        Exchange.Publish busy = () -> {
            attempts.incrementAndGet();
            throw new AccessDeniedException("heartbeat");
        };
        assertThrows(AccessDeniedException.class, () -> Exchange.replace(busy, false));
        assertEquals(1, attempts.get());
        assertThrows(AccessDeniedException.class, () -> Exchange.replace(busy, true));
        assertEquals(6, attempts.get());
        assertThrows(IOException.class, () -> Exchange.replace(() -> {
            attempts.incrementAndGet();
            throw new IOException("disk full");
        }, true));
        assertEquals(7, attempts.get());
    }
}
