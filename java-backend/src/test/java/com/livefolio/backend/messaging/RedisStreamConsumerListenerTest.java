package com.livefolio.backend.messaging;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.core.read.ListAppender;
import com.livefolio.backend.service.EventProcessorService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.connection.stream.RecordId;
import org.springframework.data.redis.connection.stream.StreamRecords;
import org.springframework.data.redis.core.StreamOperations;
import org.springframework.data.redis.core.StringRedisTemplate;

import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

@ExtendWith(MockitoExtension.class)
class RedisStreamConsumerListenerTest {

    private static final String STREAM_KEY = "github_events_stream";
    private static final String GROUP_NAME = "livefolio-workers";
    private static final RecordId MESSAGE_ID = RecordId.of("1700000000000-0");

    @Mock
    private EventProcessorService eventProcessorService;

    @Mock
    private StringRedisTemplate redisTemplate;

    @Mock
    private StreamOperations<String, Object, Object> streamOperations;

    private RedisStreamConsumerListener listener;

    @BeforeEach
    void setUp() {
        lenient().doReturn(streamOperations).when(redisTemplate).opsForStream();
        listener = new RedisStreamConsumerListener(eventProcessorService, redisTemplate, GROUP_NAME);
    }

    @Test
    @DisplayName("Should acknowledge message in Redis stream when EventProcessorService succeeds")
    void shouldAcknowledgeMessageWhenProcessingSucceeds() {
        String payload = "{\"after\":\"abc123\"}";
        MapRecord<String, String, String> record = StreamRecords.newRecord()
                .in(STREAM_KEY)
                .withId(MESSAGE_ID)
                .ofStrings(Map.of("event_type", "push", "payload", payload));

        assertDoesNotThrow(() -> listener.onMessage(record));

        verify(eventProcessorService, times(1)).process("push", payload);
        verify(streamOperations, times(1)).acknowledge(STREAM_KEY, GROUP_NAME, MESSAGE_ID);
    }

    @Test
    @DisplayName("Should not acknowledge message and not throw when EventProcessorService fails")
    void shouldNotAcknowledgeAndNotThrowWhenProcessingFails() {
        String payload = "{\"after\":\"fail123\"}";
        MapRecord<String, String, String> record = StreamRecords.newRecord()
                .in(STREAM_KEY)
                .withId(MESSAGE_ID)
                .ofStrings(Map.of("event_type", "push", "payload", payload));

        doThrow(new RuntimeException("PostgreSQL unavailable"))
                .when(eventProcessorService)
                .process("push", payload);

        assertDoesNotThrow(() -> listener.onMessage(record));

        verify(eventProcessorService, times(1)).process("push", payload);
        verify(streamOperations, never()).acknowledge(anyString(), anyString(), any(RecordId.class));
    }

    @Test
    @DisplayName("Should acknowledge and log WARN when event_type is null")
    void shouldAcknowledgeAndLogWarnWhenEventTypeIsNull() {
        MapRecord<String, String, String> record = StreamRecords.newRecord()
                .in(STREAM_KEY)
                .withId(MESSAGE_ID)
                .ofStrings(Map.of("payload", "{}"));

        Logger listenerLogger = (Logger) LoggerFactory.getLogger(RedisStreamConsumerListener.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        listenerLogger.addAppender(logAppender);

        try {
            assertDoesNotThrow(() -> listener.onMessage(record));
        } finally {
            listenerLogger.detachAppender(logAppender);
            logAppender.stop();
        }

        verify(eventProcessorService, never()).process(any(), any());
        verify(streamOperations, times(1)).acknowledge(STREAM_KEY, GROUP_NAME, MESSAGE_ID);
        assertTrue(logAppender.list.stream().anyMatch(event -> event.getLevel() == Level.WARN),
                "Malformed message with null event_type must log a WARN");
    }

    @Test
    @DisplayName("Should acknowledge and log WARN when payload is null")
    void shouldAcknowledgeAndLogWarnWhenPayloadIsNull() {
        MapRecord<String, String, String> record = StreamRecords.newRecord()
                .in(STREAM_KEY)
                .withId(MESSAGE_ID)
                .ofStrings(Map.of("event_type", "push"));

        Logger listenerLogger = (Logger) LoggerFactory.getLogger(RedisStreamConsumerListener.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        listenerLogger.addAppender(logAppender);

        try {
            assertDoesNotThrow(() -> listener.onMessage(record));
        } finally {
            listenerLogger.detachAppender(logAppender);
            logAppender.stop();
        }

        verify(eventProcessorService, never()).process(any(), any());
        verify(streamOperations, times(1)).acknowledge(STREAM_KEY, GROUP_NAME, MESSAGE_ID);
        assertTrue(logAppender.list.stream().anyMatch(event -> event.getLevel() == Level.WARN),
                "Malformed message with null payload must log a WARN");
    }

    @Test
    @DisplayName("Should not leak DB or Redis credentials in logs when processing or malformed ACK fails")
    void shouldNotLeakSensitiveDetailsInLogsWhenProcessingOrMalformedAckFails() {
        String payload = "{\"after\":\"secret-log-test\"}";
        MapRecord<String, String, String> validRecord = StreamRecords.newRecord()
                .in(STREAM_KEY)
                .withId(MESSAGE_ID)
                .ofStrings(Map.of("event_type", "push", "payload", payload));
        MapRecord<String, String, String> malformedRecord = StreamRecords.newRecord()
                .in(STREAM_KEY)
                .withId(RecordId.of("1700000000001-0"))
                .ofStrings(Map.of("event_type", "push"));

        doThrow(new RuntimeException("jdbc:postgresql://user:db_secret@host/db"))
                .when(eventProcessorService)
                .process("push", payload);
        doThrow(new RuntimeException("redis://default:secret_pass@host:6379"))
                .when(streamOperations)
                .acknowledge(STREAM_KEY, GROUP_NAME, RecordId.of("1700000000001-0"));

        Logger listenerLogger = (Logger) LoggerFactory.getLogger(RedisStreamConsumerListener.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        listenerLogger.addAppender(logAppender);

        try {
            assertDoesNotThrow(() -> listener.onMessage(validRecord));
            verify(streamOperations, never()).acknowledge(STREAM_KEY, GROUP_NAME, MESSAGE_ID);

            assertDoesNotThrow(() -> listener.onMessage(malformedRecord));
        } finally {
            listenerLogger.detachAppender(logAppender);
            logAppender.stop();
        }

        assertLogsDoNotContain(
                logAppender.list,
                List.of("db_secret", "jdbc:postgresql://", "secret_pass", "redis://")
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
