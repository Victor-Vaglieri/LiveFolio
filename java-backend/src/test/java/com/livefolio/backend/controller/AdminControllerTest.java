package com.livefolio.backend.controller;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.core.read.ListAppender;
import com.livefolio.backend.config.WebConfig;
import com.livefolio.backend.security.RateLimiterInterceptor;
import com.livefolio.backend.service.GitHubSyncService;
import com.livefolio.backend.service.SyncResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.handler.MappedInterceptor;
import org.springframework.web.util.ServletRequestPathUtils;

import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = AdminController.class, properties = {"ADMIN_SECRET=super_secret"})
class AdminControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private GitHubSyncService gitHubSyncService;

    @MockBean
    private RateLimiterInterceptor rateLimiterInterceptor;

    @BeforeEach
    void setUp() throws Exception {
        when(rateLimiterInterceptor.preHandle(any(), any(), any())).thenReturn(true);
    }

    @Test
    @DisplayName("Should return 200 OK with message, added, and updated counts when sync succeeds")
    void shouldReturnSuccessWhenRequestIsValid() throws Exception {
        when(gitHubSyncService.syncEvents())
                .thenReturn(new SyncResult(true, 5, 0, "Sync completed successfully"));

        mockMvc.perform(post("/admin/sync")
                .header("Authorization", "Bearer super_secret")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Sync completed successfully"))
                .andExpect(jsonPath("$.added").value(5))
                .andExpect(jsonPath("$.updated").value(0));

        verify(rateLimiterInterceptor, times(1)).preHandle(any(), any(), any());
    }

    @Test
    @DisplayName("Should return 502 Bad Gateway without leaking raw internal exception details when sync fails")
    void shouldReturnBadGatewayWithoutLeakingInternalErrorWhenSyncFails() throws Exception {
        when(gitHubSyncService.syncEvents())
                .thenReturn(new SyncResult(false, 0, 0, "java.net.SocketTimeoutException: token=ghp_secret123 host=10.0.0.5"));

        MvcResult result = mockMvc.perform(post("/admin/sync")
                .header("Authorization", "Bearer super_secret")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("GitHub sync failed"))
                .andExpect(jsonPath("$.message").doesNotExist())
                .andReturn();

        String responseBody = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertFalse(responseBody.contains("SocketTimeoutException"), "Response body must not leak internal exception class");
        assertFalse(responseBody.contains("ghp_secret123"), "Response body must not leak sensitive details");
        assertFalse(responseBody.contains("10.0.0.5"), "Response body must not leak internal host details");
    }

    @Test
    @DisplayName("Should return 401 Unauthorized when authorization token is invalid or missing")
    void shouldReturnErrorWhenRequestIsInvalid() throws Exception {
        mockMvc.perform(post("/admin/sync")
                .header("Authorization", "Bearer invalid_token")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Unauthorized"));

        mockMvc.perform(post("/admin/sync")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Unauthorized"));

        verifyNoInteractions(gitHubSyncService);
    }

    @Test
    @DisplayName("WebConfig should register RateLimiterInterceptor for /webhook and /admin/sync but not /health")
    void webConfigShouldRegisterRateLimiterForWebhookAndAdminSyncButNotHealth() {
        TestableInterceptorRegistry registry = new TestableInterceptorRegistry();
        WebConfig webConfig = new WebConfig(rateLimiterInterceptor);
        webConfig.addInterceptors(registry);

        List<MappedInterceptor> rateLimiterMappings = registry.registeredInterceptors().stream()
                .filter(MappedInterceptor.class::isInstance)
                .map(MappedInterceptor.class::cast)
                .filter(mapped -> mapped.getInterceptor() == rateLimiterInterceptor)
                .toList();

        assertFalse(rateLimiterMappings.isEmpty(), "WebConfig must register RateLimiterInterceptor");

        MockHttpServletRequest webhookRequest = new MockHttpServletRequest("POST", "/webhook");
        MockHttpServletRequest adminSyncRequest = new MockHttpServletRequest("POST", "/admin/sync");
        MockHttpServletRequest healthRequest = new MockHttpServletRequest("GET", "/health");
        ServletRequestPathUtils.parseAndCache(webhookRequest);
        ServletRequestPathUtils.parseAndCache(adminSyncRequest);
        ServletRequestPathUtils.parseAndCache(healthRequest);

        assertTrue(rateLimiterMappings.stream().anyMatch(m -> m.matches(webhookRequest)),
                "RateLimiterInterceptor must match /webhook");
        assertTrue(rateLimiterMappings.stream().anyMatch(m -> m.matches(adminSyncRequest)),
                "RateLimiterInterceptor must match /admin/sync");
        assertFalse(rateLimiterMappings.stream().anyMatch(m -> m.matches(healthRequest)),
                "RateLimiterInterceptor must not match /health");
    }

    @Test
    @DisplayName("Should not leak sensitive SyncResult message details in logs when sync fails")
    void shouldNotLeakSensitiveSyncResultMessageInLogsWhenSyncFails() throws Exception {
        when(gitHubSyncService.syncEvents())
                .thenReturn(new SyncResult(false, 0, 0, "token=ghp_secret123 host=10.0.0.5"));

        Logger controllerLogger = (Logger) LoggerFactory.getLogger(AdminController.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        controllerLogger.addAppender(logAppender);

        try {
            mockMvc.perform(post("/admin/sync")
                    .header("Authorization", "Bearer super_secret")
                    .contentType(MediaType.APPLICATION_JSON))
                    .andExpect(status().isBadGateway())
                    .andExpect(jsonPath("$.error").value("GitHub sync failed"));
        } finally {
            controllerLogger.detachAppender(logAppender);
            logAppender.stop();
        }

        assertLogsDoNotContain(logAppender.list, List.of("ghp_secret123", "10.0.0.5"));
    }

    @Test
    @DisplayName("Should trigger historical sync when days parameter is valid")
    void shouldTriggerHistoricalSyncWhenDaysParamIsValid() throws Exception {
        when(gitHubSyncService.syncHistoricalCommits(365))
                .thenReturn(new SyncResult(true, 12, 0, "Historical sync completed successfully"));

        mockMvc.perform(post("/admin/sync")
                .param("days", "365")
                .header("Authorization", "Bearer super_secret")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Historical sync completed successfully"))
                .andExpect(jsonPath("$.added").value(12))
                .andExpect(jsonPath("$.updated").value(0));

        verify(gitHubSyncService, times(1)).syncHistoricalCommits(365);
        verify(gitHubSyncService, never()).syncEvents();
    }

    @Test
    @DisplayName("Should return 400 Bad Request when days parameter is out of range")
    void shouldReturnBadRequestWhenDaysParamIsOutOfRange() throws Exception {
        mockMvc.perform(post("/admin/sync")
                .param("days", "0")
                .header("Authorization", "Bearer super_secret")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").isNotEmpty());

        mockMvc.perform(post("/admin/sync")
                .param("days", "366")
                .header("Authorization", "Bearer super_secret")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").isNotEmpty());

        verifyNoInteractions(gitHubSyncService);
    }

    @Test
    @DisplayName("Should return 502 Bad Gateway without leaking logs or body when historical sync fails")
    void shouldReturnBadGatewayWithoutLeakingLogsOrBodyWhenHistoricalSyncFails() throws Exception {
        when(gitHubSyncService.syncHistoricalCommits(365))
                .thenReturn(new SyncResult(false, 0, 0, "token=ghp_secret123 host=10.0.0.5"));

        Logger controllerLogger = (Logger) LoggerFactory.getLogger(AdminController.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        controllerLogger.addAppender(logAppender);

        MvcResult result;
        try {
            result = mockMvc.perform(post("/admin/sync")
                    .param("days", "365")
                    .header("Authorization", "Bearer super_secret")
                    .contentType(MediaType.APPLICATION_JSON))
                    .andExpect(status().isBadGateway())
                    .andExpect(jsonPath("$.error").value("GitHub sync failed"))
                    .andExpect(jsonPath("$.message").doesNotExist())
                    .andReturn();
        } finally {
            controllerLogger.detachAppender(logAppender);
            logAppender.stop();
        }

        String responseBody = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertFalse(responseBody.contains("ghp_secret123"), "Response body must not leak sensitive details");
        assertFalse(responseBody.contains("10.0.0.5"), "Response body must not leak internal host details");
        assertLogsDoNotContain(logAppender.list, List.of("ghp_secret123", "10.0.0.5"));
    }

    @Test
    @DisplayName("Should return 401 Unauthorized for historical sync when token is invalid")
    void shouldReturnUnauthorizedForHistoricalSyncWhenTokenIsInvalid() throws Exception {
        mockMvc.perform(post("/admin/sync")
                .param("days", "365")
                .header("Authorization", "Bearer invalid_token")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Unauthorized"));

        verifyNoInteractions(gitHubSyncService);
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

    private static class TestableInterceptorRegistry extends InterceptorRegistry {
        List<Object> registeredInterceptors() {
            return super.getInterceptors();
        }
    }
}
