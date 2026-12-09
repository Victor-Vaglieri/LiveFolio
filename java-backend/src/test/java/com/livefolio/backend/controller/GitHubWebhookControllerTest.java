package com.livefolio.backend.controller;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.core.StreamOperations;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Controller Test (Unit Test for Webhook Controller).
 * Isola o recebimento dos eventos HTTP validando a segurança criptográfica HMAC.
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
    private org.springframework.data.redis.core.ValueOperations<String, String> valueOperations;

    @Autowired
    private GitHubWebhookController controller;

    private final String webhookSecret = "github_test_secret";
    private final String payload = "{\"action\": \"opened\", \"issue\": {\"title\": \"Test\"}}";

    @BeforeEach
    void setUp() {
        // Injeção do secret de teste diretamente no controller
        ReflectionTestUtils.setField(controller, "secret", webhookSecret);
        
        // Configura os mocks do Redis
        doReturn(streamOperations).when(redisTemplate).opsForStream();
        doReturn(valueOperations).when(redisTemplate).opsForValue();
    }

    @Test
    @DisplayName("Should process webhook and push to stream when signature is valid")
    void shouldAcceptWebhookWithValidSignature() throws Exception {
        String signature = "sha256=" + generateHmac256(payload, webhookSecret);

        mockMvc.perform(post("/webhook")
                .header("X-Hub-Signature-256", signature)
                .header("X-GitHub-Event", "issues")
                .content(payload)
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("Event received and pushed to stream"));

        verify(streamOperations, times(1)).add(ArgumentMatchers.<MapRecord<String, String, String>>any());
    }

    @Test
    @DisplayName("Should return 401 Unauthorized when signature is invalid")
    void shouldRejectWebhookWithInvalidSignature() throws Exception {
        String badSignature = "sha256=invalidhash1234567890abcdef";

        mockMvc.perform(post("/webhook")
                .header("X-Hub-Signature-256", badSignature)
                .header("X-GitHub-Event", "push")
                .content(payload)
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
                .content(payload)
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Invalid signature"));

        verify(streamOperations, never()).add(ArgumentMatchers.<MapRecord<String, String, String>>any());
    }

    @Test
    @DisplayName("Should not leak signature, digest, secret, or debug labels to System.out, System.err, or SLF4J logs")
    void shouldNotLeakSignatureOrSecretDetailsToStdoutStderrOrLogs() throws Exception {
        String validHmacHex = generateHmac256(payload, webhookSecret);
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
                    .header("X-GitHub-Event", "issues")
                    .content(payload)
                    .contentType(MediaType.APPLICATION_JSON))
                    .andExpect(status().isAccepted());

            mockMvc.perform(post("/webhook")
                    .header("X-Hub-Signature-256", invalidSignature)
                    .header("X-GitHub-Event", "push")
                    .content(payload)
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
        String signature = "sha256=" + generateHmac256(payload, webhookSecret);
        when(streamOperations.add(ArgumentMatchers.<MapRecord<String, String, String>>any()))
                .thenThrow(new RuntimeException("sensitive redis://default:secret@host error"));

        MvcResult result = mockMvc.perform(post("/webhook")
                .header("X-Hub-Signature-256", signature)
                .header("X-GitHub-Event", "issues")
                .content(payload)
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.error").value("Internal server error"))
                .andExpect(jsonPath("$.message").doesNotExist())
                .andReturn();

        String responseBody = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertFalse(responseBody.contains("sensitive"), "Response body must not leak internal exception details");
        assertFalse(responseBody.contains("redis://"), "Response body must not leak Redis connection strings");
    }

    // Método utilitário para forjar uma assinatura válida no teste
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
