package com.livefolio.backend.service;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.livefolio.backend.domain.GithubEvent;
import com.livefolio.backend.repository.GithubEventRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.slf4j.LoggerFactory;

import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class EventProcessorServiceTest {

    @Mock
    private GithubEventRepository repository;

    @Mock
    private RedisProjectionService projectionService;

    private ObjectMapper objectMapper;
    private EventProcessorService processorService;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        processorService = new EventProcessorService(repository, projectionService, objectMapper);
    }

    @Test
    @DisplayName("Should ignore non-push events completely")
    void shouldIgnoreNonPushEvents() {
        processorService.process("issues", "{}");

        verify(repository, never()).existsByCommit(anyString());
        verify(repository, never()).save(any());
        verify(projectionService, never()).updateProjections(anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    @DisplayName("Should check idempotency by after SHA, save new push event, and update projections")
    void shouldProcessAndSaveNewPushEvent() {
        String sha = "a1b2c3d4e5f6";
        String jsonPayload = """
                {
                  "after": "a1b2c3d4e5f6",
                  "ref": "refs/heads/main",
                  "repository": {
                    "full_name": "victor/livefolio"
                  },
                  "sender": {
                    "login": "victor"
                  }
                }
                """;
        when(repository.existsByCommit(sha)).thenReturn(false);

        processorService.process("push", jsonPayload);

        verify(repository, times(1)).existsByCommit(sha);
        ArgumentCaptor<GithubEvent> captor = ArgumentCaptor.forClass(GithubEvent.class);
        verify(repository, times(1)).save(captor.capture());

        GithubEvent savedEvent = captor.getValue();
        assertEquals("victor/livefolio", savedEvent.getRepo());
        assertEquals("victor", savedEvent.getAuthor());
        assertEquals("refs/heads/main", savedEvent.getBranch());
        assertEquals("push", savedEvent.getEventType());
        assertEquals(jsonPayload, savedEvent.getPayload());

        verify(projectionService, times(1))
                .updateProjections("push", "victor/livefolio", "victor", "refs/heads/main", jsonPayload);
    }

    @Test
    @DisplayName("Should skip duplicate push event when commit SHA already exists")
    void shouldSkipDuplicatePushEvent() {
        String sha = "duplicate-sha-123";
        String jsonPayload = """
                {
                  "after": "duplicate-sha-123",
                  "ref": "refs/heads/main",
                  "repository": {
                    "full_name": "victor/livefolio"
                  },
                  "sender": {
                    "login": "victor"
                  }
                }
                """;
        when(repository.existsByCommit(sha)).thenReturn(true);

        processorService.process("push", jsonPayload);

        verify(repository, times(1)).existsByCommit(sha);
        verify(repository, never()).save(any());
        verify(projectionService, never()).updateProjections(anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    @DisplayName("Should propagate exception when PostgreSQL persistence fails so transaction rolls back and stream is not acknowledged")
    void shouldPropagateExceptionWhenRepositorySaveFails() {
        String sha = "fail-save-sha-456";
        String jsonPayload = """
                {
                  "after": "fail-save-sha-456",
                  "ref": "refs/heads/main",
                  "repository": {
                    "full_name": "victor/livefolio"
                  },
                  "sender": {
                    "login": "victor"
                  }
                }
                """;
        when(repository.existsByCommit(sha)).thenReturn(false);
        when(repository.save(any(GithubEvent.class))).thenThrow(new RuntimeException("PostgreSQL write error"));

        assertThrows(RuntimeException.class, () -> processorService.process("push", jsonPayload));

        verify(projectionService, never()).updateProjections(anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    @DisplayName("Should keep persisted event and not fail when only Redis projection update throws")
    void shouldNotFailWhenProjectionUpdateFails() {
        String sha = "proj-fail-sha-789";
        String jsonPayload = """
                {
                  "after": "proj-fail-sha-789",
                  "ref": "refs/heads/main",
                  "repository": {
                    "full_name": "victor/livefolio"
                  },
                  "sender": {
                    "login": "victor"
                  }
                }
                """;
        when(repository.existsByCommit(sha)).thenReturn(false);
        doThrow(new RuntimeException("Redis projection failed"))
                .when(projectionService)
                .updateProjections("push", "victor/livefolio", "victor", "refs/heads/main", jsonPayload);

        assertDoesNotThrow(() -> processorService.process("push", jsonPayload));

        verify(repository, times(1)).save(any(GithubEvent.class));
        verify(projectionService, times(1))
                .updateProjections("push", "victor/livefolio", "victor", "refs/heads/main", jsonPayload);
    }

    @Test
    @DisplayName("Should fallback to pusher.name when sender.login is absent")
    void shouldFallbackToPusherNameWhenSenderLoginIsAbsent() {
        String sha = "pusher-fallback-sha";
        String jsonPayload = """
                {
                  "after": "pusher-fallback-sha",
                  "ref": "refs/heads/feature",
                  "repository": {
                    "full_name": "victor/livefolio"
                  },
                  "pusher": {
                    "name": "pusher-author"
                  }
                }
                """;
        when(repository.existsByCommit(sha)).thenReturn(false);

        processorService.process("push", jsonPayload);

        ArgumentCaptor<GithubEvent> captor = ArgumentCaptor.forClass(GithubEvent.class);
        verify(repository, times(1)).save(captor.capture());
        assertEquals("pusher-author", captor.getValue().getAuthor());

        verify(projectionService, times(1))
                .updateProjections("push", "victor/livefolio", "pusher-author", "refs/heads/feature", jsonPayload);
    }

    @Test
    @DisplayName("Should not leak Redis credentials or secret payloads in logs on projection failure or invalid JSON")
    void shouldNotLeakSensitiveDetailsInLogsWhenProjectionFailsOrPayloadIsInvalid() {
        String sha = "log-hygiene-sha";
        String validPayload = """
                {
                  "after": "log-hygiene-sha",
                  "ref": "refs/heads/main",
                  "repository": {
                    "full_name": "victor/livefolio"
                  },
                  "sender": {
                    "login": "victor"
                  }
                }
                """;
        when(repository.existsByCommit(sha)).thenReturn(false);
        doThrow(new RuntimeException("redis://default:secret_pass@host:6379"))
                .when(projectionService)
                .updateProjections("push", "victor/livefolio", "victor", "refs/heads/main", validPayload);

        Logger serviceLogger = (Logger) LoggerFactory.getLogger(EventProcessorService.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        serviceLogger.addAppender(logAppender);

        try {
            assertDoesNotThrow(() -> processorService.process("push", validPayload));
            verify(repository, times(1)).save(any(GithubEvent.class));

            assertThrows(RuntimeException.class, () -> processorService.process("push", "{invalid ghp_secret123"));
        } finally {
            serviceLogger.detachAppender(logAppender);
            logAppender.stop();
        }

        assertLogsDoNotContain(logAppender.list, List.of("secret_pass", "redis://", "ghp_secret123"));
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
