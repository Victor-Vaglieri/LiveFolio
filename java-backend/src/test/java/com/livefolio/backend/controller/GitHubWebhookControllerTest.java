package com.livefolio.backend.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.core.StreamOperations;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;

import static org.mockito.ArgumentMatchers.any;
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

        verify(streamOperations, times(1)).add(any(MapRecord.class));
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

        verify(streamOperations, never()).add(any(MapRecord.class));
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

        verify(streamOperations, never()).add(any(MapRecord.class));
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
