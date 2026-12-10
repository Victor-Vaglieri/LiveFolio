package com.livefolio.backend.controller;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.connection.stream.StreamRecords;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

/**
 * Endpoint para receber Webhooks do GitHub.
 */
@RestController
@RequestMapping("/webhook")
public class GitHubWebhookController {

    private static final Logger log = LoggerFactory.getLogger(GitHubWebhookController.class);

    private final StringRedisTemplate redisTemplate;
    private final String secret;

    @Value("${livefolio.redis.stream.key:github_events_stream}")
    private String streamKey = "github_events_stream";

    @Value("${livefolio.redis.stream.max-len:1000}")
    private long streamMaxLen = 1000L;

    public GitHubWebhookController(
            StringRedisTemplate redisTemplate,
            @Value("${GITHUB_WEBHOOK_SECRET:}") String secret) {
        this.redisTemplate = redisTemplate;
        this.secret = secret;
    }

    @PostMapping
    public ResponseEntity<Map<String, String>> handleWebhook(
            @RequestHeader(value = "X-Hub-Signature-256", required = false) String signature,
            @RequestHeader(value = "X-GitHub-Event", defaultValue = "unknown") String eventType,
            @RequestHeader(value = "X-GitHub-Delivery", required = false) String deliveryId,
            @RequestBody String payload) {

        if (!validateSignature(payload, signature)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Invalid signature"));
        }

        if ("ping".equals(eventType)) {
            return ResponseEntity.ok(Map.of("status", "Pong"));
        }

        if (!"push".equals(eventType)) {
            return ResponseEntity.accepted().body(Map.of("status", "Event ignored"));
        }

        try {
            Map<String, String> eventData = new HashMap<>();
            eventData.put("payload", payload);
            eventData.put("received_at", Instant.now().toString());
            eventData.put("event_type", "push");
            eventData.put("delivery_id", deliveryId != null ? deliveryId : "");

            MapRecord<String, String, String> record = StreamRecords.newRecord()
                    .in(streamKey)
                    .ofStrings(eventData);

            redisTemplate.opsForStream().add(record);

            try {
                redisTemplate.opsForStream().trim(streamKey, streamMaxLen, true);
            } catch (Exception trimEx) {
                log.warn("Failed to trim Redis stream {} ({})", streamKey, trimEx.getClass().getSimpleName());
            }

            return ResponseEntity.accepted()
                    .body(Map.of("status", "Event received and pushed to stream"));

        } catch (Exception e) {
            log.error("Failed to enqueue GitHub webhook event ({})", e.getClass().getSimpleName());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Internal server error"));
        }
    }

    private boolean validateSignature(String payload, String signature) {
        if (signature == null || secret == null || secret.isEmpty()) {
            return false;
        }

        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            SecretKeySpec secretKeySpec = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
            mac.init(secretKeySpec);
            byte[] hashBytes = mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));

            StringBuilder sb = new StringBuilder();
            for (byte b : hashBytes) {
                sb.append(String.format("%02x", b));
            }
            String expectedSignature = "sha256=" + sb;

            return MessageDigest.isEqual(
                    expectedSignature.getBytes(StandardCharsets.UTF_8),
                    signature.getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            log.error("Failed to validate GitHub webhook signature ({})", e.getClass().getSimpleName());
            return false;
        }
    }
}
