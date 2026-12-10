package com.livefolio.backend.service;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;

import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class StartupSyncRunnerTest {

    @Mock
    private GitHubSyncService gitHubSyncService;

    private StartupSyncRunner startupSyncRunner;

    @BeforeEach
    void setUp() {
        startupSyncRunner = new StartupSyncRunner(gitHubSyncService);
    }

    @Test
    @DisplayName("Should trigger GitHubSyncService.syncEvents asynchronously without blocking ApplicationReadyEvent")
    void shouldTriggerSyncAsynchronouslyOnApplicationReady() throws InterruptedException {
        CountDownLatch startedLatch = new CountDownLatch(1);
        CountDownLatch releaseLatch = new CountDownLatch(1);
        CountDownLatch finishedLatch = new CountDownLatch(1);
        AtomicReference<String> workerThreadName = new AtomicReference<>();
        String callerThreadName = Thread.currentThread().getName();

        when(gitHubSyncService.syncEvents()).thenAnswer(invocation -> {
            workerThreadName.set(Thread.currentThread().getName());
            startedLatch.countDown();
            releaseLatch.await(5, TimeUnit.SECONDS);
            finishedLatch.countDown();
            return new SyncResult(true, 2, 0, "Startup sync completed");
        });

        long startNanos = System.nanoTime();
        startupSyncRunner.onApplicationEvent(mock(ApplicationReadyEvent.class));
        long elapsedMillis = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNanos);

        assertTrue(elapsedMillis < 1000,
                "onApplicationEvent must return immediately without blocking on syncEvents (took " + elapsedMillis + "ms)");
        assertTrue(startedLatch.await(2, TimeUnit.SECONDS),
                "syncEvents() must be invoked asynchronously after ApplicationReadyEvent");
        assertNotEquals(callerThreadName, workerThreadName.get(),
                "syncEvents() must execute on a background thread rather than the caller thread");

        releaseLatch.countDown();
        assertTrue(finishedLatch.await(2, TimeUnit.SECONDS), "Background sync should complete once released");
        verify(gitHubSyncService, times(1)).syncEvents();
    }

    @Test
    @DisplayName("Should catch exceptions from GitHubSyncService without crashing application startup")
    void shouldCatchExceptionsWithoutCrashingStartup() throws InterruptedException {
        CountDownLatch calledLatch = new CountDownLatch(1);

        when(gitHubSyncService.syncEvents()).thenAnswer(invocation -> {
            calledLatch.countDown();
            throw new RuntimeException("GitHub API unreachable on startup");
        });

        assertDoesNotThrow(() -> startupSyncRunner.onApplicationEvent(mock(ApplicationReadyEvent.class)));
        assertTrue(calledLatch.await(2, TimeUnit.SECONDS), "syncEvents() should have been invoked");
        verify(gitHubSyncService, times(1)).syncEvents();
    }

    @Test
    @DisplayName("Should not leak tokens, hosts, or Redis credentials in logs when startup sync fails or throws")
    void shouldNotLeakSensitiveDetailsInLogsWhenStartupSyncFailsOrThrows() throws InterruptedException {
        CountDownLatch logEventsLatch = new CountDownLatch(2);
        CountDownLatch firstCallLatch = new CountDownLatch(1);
        CountDownLatch secondCallLatch = new CountDownLatch(1);

        Logger runnerLogger = (Logger) LoggerFactory.getLogger(StartupSyncRunner.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>() {
            @Override
            protected void append(ILoggingEvent eventObject) {
                super.append(eventObject);
                logEventsLatch.countDown();
            }
        };
        logAppender.start();
        runnerLogger.addAppender(logAppender);

        try {
            when(gitHubSyncService.syncEvents())
                    .thenAnswer(invocation -> {
                        firstCallLatch.countDown();
                        return new SyncResult(false, 0, 0, "token=ghp_secret123 host=10.0.0.5");
                    })
                    .thenAnswer(invocation -> {
                        secondCallLatch.countDown();
                        throw new RuntimeException("token=ghp_secret123 redis://default:secret_pass@host:6379");
                    });

            assertDoesNotThrow(() -> startupSyncRunner.onApplicationEvent(mock(ApplicationReadyEvent.class)));
            assertTrue(firstCallLatch.await(2, TimeUnit.SECONDS), "First startup sync call should execute");

            assertDoesNotThrow(() -> startupSyncRunner.onApplicationEvent(mock(ApplicationReadyEvent.class)));
            assertTrue(secondCallLatch.await(2, TimeUnit.SECONDS), "Second startup sync call should execute");

            assertTrue(logEventsLatch.await(2, TimeUnit.SECONDS),
                    "StartupSyncRunner should emit warning logs for failed and throwing startup syncs");
        } finally {
            runnerLogger.detachAppender(logAppender);
            logAppender.stop();
        }

        assertLogsDoNotContain(
                logAppender.list,
                List.of("ghp_secret123", "10.0.0.5", "secret_pass", "redis://")
        );
    }

    private static void assertLogsDoNotContain(List<ILoggingEvent> events, List<String> forbiddenTokens) {
        for (ILoggingEvent event : events) {
            String message = event.getFormattedMessage();
            for (String token : forbiddenTokens) {
                if (message != null) {
                    assertFalse(message.contains(token),
                            "Log message must not leak sensitive token '" + token + "': " + message);
                }
                assertThrowableProxyDoesNotContain(
                        event.getThrowableProxy(),
                        token,
                        Collections.newSetFromMap(new IdentityHashMap<>())
                );
            }
        }
    }

    private static void assertThrowableProxyDoesNotContain(
            IThrowableProxy proxy,
            String token,
            Set<IThrowableProxy> visited) {
        if (proxy == null || !visited.add(proxy)) {
            return;
        }
        if (proxy.getMessage() != null) {
            assertFalse(proxy.getMessage().contains(token),
                    "Log throwable proxy must not leak sensitive token '" + token + "': " + proxy.getMessage());
        }
        assertThrowableProxyDoesNotContain(proxy.getCause(), token, visited);
        IThrowableProxy[] suppressed = proxy.getSuppressed();
        if (suppressed != null) {
            for (IThrowableProxy sup : suppressed) {
                assertThrowableProxyDoesNotContain(sup, token, visited);
            }
        }
    }
}
