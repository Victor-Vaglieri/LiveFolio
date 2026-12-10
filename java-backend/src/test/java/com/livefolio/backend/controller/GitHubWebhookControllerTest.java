package com.livefolio.backend.controller;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.core.read.ListAppender;
import com.livefolio.backend.security.RateLimiterInterceptor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.core.StreamOperations;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.util.ReflectionUtils;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.Parameter;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Controller Test (Unit Test for Webhook Controller).
 * Isola o recebimento dos eventos HTTP validando a segurança criptográfica HMAC,
 * roteamento por tipo de evento (push/ping/outros), delivery_id e trim do Redis Stream.
 */
@WebMvcTest(controllers = GitHubWebhookController.class)
class GitHubWebhookControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private StringRedisTemplate redisTemplate;

    @MockBean
    private StreamOperations<String, Object, Object> streamOperations;

    @MockBean
    private RateLimiterInterceptor rateLimiterInterceptor;

    @Autowired
    private GitHubWebhookController controller;

    private final String webhookSecret = "github_test_secret";
    private final String pushPayload = "{\"ref\": \"refs/heads/main\", \"after\": \"abc123def456\", \"repository\": {\"full_name\": \"victor/livefolio\"}}";
    private final String issuePayload = "{\"action\": \"opened\", \"issue\": {\"title\": \"Test\"}}";
    private final String pingPayload = "{\"zen\": \"Keep it logically awesome.\"}";

    @BeforeEach
    void setUp() throws Exception {
        ReflectionTestUtils.setField(controller, "secret", webhookSecret);
        doReturn(streamOperations).when(redisTemplate).opsForStream();
        when(rateLimiterInterceptor.preHandle(any(), any(), any())).thenReturn(true);
    }

    @Test
    @DisplayName("Should process push webhook, include delivery_id in stream, and apply approximate trim")
    void shouldAcceptPushWebhookWithValidSignatureAndTrimStream() throws Exception {
        String signature = "sha256=" + generateHmac256(pushPayload, webhookSecret);
        String deliveryId = "72d3162e-cc78-11e3-81ab-4c9367dc0958";

        mockMvc.perform(post("/webhook")
                .header("X-Hub-Signature-256", signature)
                .header("X-GitHub-Event", "push")
                .header("X-GitHub-Delivery", deliveryId)
                .content(pushPayload)
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("Event received and pushed to stream"));

        verify(streamOperations, times(1)).add(ArgumentMatchers.<MapRecord<String, String, String>>argThat(record ->
                record != null
                        && "github_events_stream".equals(record.getStream())
                        && "push".equals(record.getValue().get("event_type"))
                        && pushPayload.equals(record.getValue().get("payload"))
                        && deliveryId.equals(record.getValue().get("delivery_id"))
                        && record.getValue().get("received_at") != null
        ));
        verify(streamOperations, times(1)).trim(eq("github_events_stream"), eq(1000L), eq(true));
    }

    @Test
    @DisplayName("Should return 200 OK Pong for ping event without pushing to Redis stream")
    void shouldReturnPongForPingEventWithoutPushingToStream() throws Exception {
        String signature = "sha256=" + generateHmac256(pingPayload, webhookSecret);

        mockMvc.perform(post("/webhook")
                .header("X-Hub-Signature-256", signature)
                .header("X-GitHub-Event", "ping")
                .content(pingPayload)
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("Pong"));

        verify(streamOperations, never()).add(ArgumentMatchers.<MapRecord<String, String, String>>any());
        verify(streamOperations, never()).trim(anyString(), anyLong(), anyBoolean());
    }

    @Test
    @DisplayName("Should return 202 Accepted Event ignored for non-push events without pushing to Redis stream")
    void shouldIgnoreNonPushEventWithoutPushingToStream() throws Exception {
        String signature = "sha256=" + generateHmac256(issuePayload, webhookSecret);

        mockMvc.perform(post("/webhook")
                .header("X-Hub-Signature-256", signature)
                .header("X-GitHub-Event", "issues")
                .content(issuePayload)
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("Event ignored"));

        verify(streamOperations, never()).add(ArgumentMatchers.<MapRecord<String, String, String>>any());
        verify(streamOperations, never()).trim(anyString(), anyLong(), anyBoolean());
    }

    @Test
    @DisplayName("Should return 401 Unauthorized when signature is invalid")
    void shouldRejectWebhookWithInvalidSignature() throws Exception {
        String badSignature = "sha256=invalidhash1234567890abcdef";

        mockMvc.perform(post("/webhook")
                .header("X-Hub-Signature-256", badSignature)
                .header("X-GitHub-Event", "push")
                .content(pushPayload)
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Invalid signature"));

        verify(streamOperations, never()).add(ArgumentMatchers.<MapRecord<String, String, String>>any());
    }

    @Test
    @DisplayName("Should return 401 Unauthorized when signature is missing")
    void shouldRejectWebhookWithoutSignature() throws Exception {
        mockMvc.perform(post("/webhook")
                .header("X-GitHub-Event", "push")
                .content(pushPayload)
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Invalid signature"));

        verify(streamOperations, never()).add(ArgumentMatchers.<MapRecord<String, String, String>>any());
    }

    @Test
    @DisplayName("Should not leak signature, digest, secret, or debug labels to System.out, System.err, or SLF4J logs")
    void shouldNotLeakSignatureOrSecretDetailsToStdoutStderrOrLogs() throws Exception {
        String validHmacHex = generateHmac256(pushPayload, webhookSecret);
        String validSignature = "sha256=" + validHmacHex;
        String invalidSignature = "sha256=invalidhash1234567890abcdef";

        PrintStream originalOut = System.out;
        PrintStream originalErr = System.err;
        ByteArrayOutputStream capturedOut = new ByteArrayOutputStream();
        ByteArrayOutputStream capturedErr = new ByteArrayOutputStream();

        Logger controllerLogger = (Logger) LoggerFactory.getLogger(GitHubWebhookController.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        controllerLogger.addAppender(logAppender);

        try {
            System.setOut(new PrintStream(capturedOut, true, StandardCharsets.UTF_8));
            System.setErr(new PrintStream(capturedErr, true, StandardCharsets.UTF_8));

            mockMvc.perform(post("/webhook")
                    .header("X-Hub-Signature-256", validSignature)
                    .header("X-GitHub-Event", "push")
                    .content(pushPayload)
                    .contentType(MediaType.APPLICATION_JSON))
                    .andExpect(status().isAccepted());

            mockMvc.perform(post("/webhook")
                    .header("X-Hub-Signature-256", invalidSignature)
                    .header("X-GitHub-Event", "push")
                    .content(pushPayload)
                    .contentType(MediaType.APPLICATION_JSON))
                    .andExpect(status().isUnauthorized());
        } finally {
            controllerLogger.detachAppender(logAppender);
            logAppender.stop();
            System.setOut(originalOut);
            System.setErr(originalErr);
        }

        String stdout = capturedOut.toString(StandardCharsets.UTF_8);
        String stderr = capturedErr.toString(StandardCharsets.UTF_8);
        List<String> logMessages = logAppender.list.stream()
                .map(ILoggingEvent::getFormattedMessage)
                .filter(msg -> msg != null)
                .toList();

        List<String> forbiddenTokens = List.of(
                validHmacHex,
                validSignature,
                invalidSignature,
                webhookSecret,
                "Expected signature",
                "Secret length",
                "Secret is empty"
        );

        for (String token : forbiddenTokens) {
            assertFalse(stdout.contains(token), "System.out must not leak sensitive value/label: " + token);
            assertFalse(stderr.contains(token), "System.err must not leak sensitive value/label: " + token);
            for (String logMessage : logMessages) {
                assertFalse(logMessage.contains(token), "SLF4J/Logback log must not leak sensitive value/label: " + token);
            }
        }
    }

    @Test
    @DisplayName("Should return 500 without leaking exception details when Redis stream push fails")
    void shouldReturnInternalServerErrorWithoutLeakingExceptionMessage() throws Exception {
        String signature = "sha256=" + generateHmac256(pushPayload, webhookSecret);
        when(streamOperations.add(ArgumentMatchers.<MapRecord<String, String, String>>any()))
                .thenThrow(new RuntimeException("sensitive redis://default:secret@host error"));

        MvcResult result = mockMvc.perform(post("/webhook")
                .header("X-Hub-Signature-256", signature)
                .header("X-GitHub-Event", "push")
                .content(pushPayload)
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.error").value("Internal server error"))
                .andExpect(jsonPath("$.message").doesNotExist())
                .andReturn();

        String responseBody = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertFalse(responseBody.contains("sensitive"), "Response body must not leak internal exception details");
        assertFalse(responseBody.contains("redis://"), "Response body must not leak Redis connection strings");
    }

    @Test
    @DisplayName("Should use configurable livefolio.redis.stream.key property for stream add and trim")
    void shouldUseConfigurableStreamKeyForAddAndTrim() throws Exception {
        String expectedPlaceholder = "${livefolio.redis.stream.key:github_events_stream}";
        assertTrue(hasValueAnnotation(GitHubWebhookController.class, expectedPlaceholder),
                "GitHubWebhookController must inject @Value(\"" + expectedPlaceholder + "\")");

        String signature = "sha256=" + generateHmac256(pushPayload, webhookSecret);
        String deliveryId = "custom-stream-delivery-001";
        String customStreamKey = "custom_github_stream";

        try {
            ReflectionTestUtils.setField(controller, "streamKey", customStreamKey);

            mockMvc.perform(post("/webhook")
                    .header("X-Hub-Signature-256", signature)
                    .header("X-GitHub-Event", "push")
                    .header("X-GitHub-Delivery", deliveryId)
                    .content(pushPayload)
                    .contentType(MediaType.APPLICATION_JSON))
                    .andExpect(status().isAccepted())
                    .andExpect(jsonPath("$.status").value("Event received and pushed to stream"));

            verify(streamOperations, times(1)).add(ArgumentMatchers.<MapRecord<String, String, String>>argThat(record ->
                    record != null
                            && customStreamKey.equals(record.getStream())
                            && "push".equals(record.getValue().get("event_type"))
                            && pushPayload.equals(record.getValue().get("payload"))
                            && deliveryId.equals(record.getValue().get("delivery_id"))
            ));
            verify(streamOperations, times(1)).trim(eq(customStreamKey), eq(1000L), eq(true));
        } finally {
            if (ReflectionUtils.findField(GitHubWebhookController.class, "streamKey") != null) {
                ReflectionTestUtils.setField(controller, "streamKey", "github_events_stream");
            }
        }
    }

    @Test
    @DisplayName("Should not leak Redis credentials or URLs in logs when stream add or trim throws")
    void shouldNotLeakRedisSecretsInLogsWhenAddOrTrimFails() throws Exception {
        String signature = "sha256=" + generateHmac256(pushPayload, webhookSecret);
        RuntimeException redisFailure = new RuntimeException("redis://default:secret_pass@host:6379");

        Logger controllerLogger = (Logger) LoggerFactory.getLogger(GitHubWebhookController.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        controllerLogger.addAppender(logAppender);

        try {
            doThrow(redisFailure).when(streamOperations).add(ArgumentMatchers.<MapRecord<String, String, String>>any());

            mockMvc.perform(post("/webhook")
                    .header("X-Hub-Signature-256", signature)
                    .header("X-GitHub-Event", "push")
                    .content(pushPayload)
                    .contentType(MediaType.APPLICATION_JSON))
                    .andExpect(status().isInternalServerError());

            doReturn(null).when(streamOperations).add(ArgumentMatchers.<MapRecord<String, String, String>>any());
            doThrow(redisFailure).when(streamOperations).trim(anyString(), anyLong(), anyBoolean());

            mockMvc.perform(post("/webhook")
                    .header("X-Hub-Signature-256", signature)
                    .header("X-GitHub-Event", "push")
                    .content(pushPayload)
                    .contentType(MediaType.APPLICATION_JSON))
                    .andExpect(status().isAccepted());
        } finally {
            controllerLogger.detachAppender(logAppender);
            logAppender.stop();
        }

        assertLogsDoNotContain(logAppender.list, List.of("secret_pass", "redis://"));
    }

    private static boolean hasValueAnnotation(Class<?> type, String expectedValue) {
        for (Field field : type.getDeclaredFields()) {
            Value annotation = field.getAnnotation(Value.class);
            if (annotation != null && expectedValue.equals(annotation.value())) {
                return true;
            }
        }
        for (Constructor<?> ctor : type.getDeclaredConstructors()) {
            for (Parameter parameter : ctor.getParameters()) {
                Value annotation = parameter.getAnnotation(Value.class);
                if (annotation != null && expectedValue.equals(annotation.value())) {
                    return true;
                }
            }
        }
        return false;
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

    private String generateHmac256(String data, String secretKey) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        SecretKeySpec secretKeySpec = new SecretKeySpec(secretKey.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        mac.init(secretKeySpec);
        byte[] hashBytes = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        for (byte b : hashBytes) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }
}
