package com.livefolio.backend.controller;

import com.livefolio.backend.service.GitHubSyncService;
import com.livefolio.backend.service.SyncResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Map;

/**
 * Controller administrativo para acionar a sincronização com o GitHub.
 */
@RestController
@RequestMapping("/admin")
public class AdminController {

    private static final Logger log = LoggerFactory.getLogger(AdminController.class);
    private static final int MIN_HISTORICAL_DAYS = 1;
    private static final int MAX_HISTORICAL_DAYS = 365;

    private final GitHubSyncService syncService;

    @Value("${ADMIN_SECRET:}")
    private String adminSecret;

    public AdminController(GitHubSyncService syncService) {
        this.syncService = syncService;
    }

    @PostMapping("/sync")
    public ResponseEntity<Map<String, Object>> triggerSync(
            @RequestHeader(value = "Authorization", defaultValue = "") String authorization,
            @RequestParam(value = "days", required = false) Integer days) {

        if (adminSecret == null || adminSecret.isEmpty()
                || !constantTimeEquals("Bearer " + adminSecret, authorization)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized"));
        }

        if (days != null && (days < MIN_HISTORICAL_DAYS || days > MAX_HISTORICAL_DAYS)) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", "days must be between 1 and 365"));
        }

        SyncResult result = days != null
                ? syncService.syncHistoricalCommits(days)
                : syncService.syncEvents();

        if (!result.success()) {
            log.error("GitHub sync failed via /admin/sync (historical={})", days != null);
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(Map.of("error", "GitHub sync failed"));
        }

        return ResponseEntity.ok(Map.of(
                "message", result.message(),
                "added", result.added(),
                "updated", result.updated()
        ));
    }

    private static boolean constantTimeEquals(String expected, String actual) {
        if (expected == null || actual == null) {
            return false;
        }
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                actual.getBytes(StandardCharsets.UTF_8)
        );
    }
}
