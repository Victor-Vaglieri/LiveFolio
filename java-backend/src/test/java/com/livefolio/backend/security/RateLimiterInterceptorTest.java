package com.livefolio.backend.security;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentMatchers;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RateLimiterInterceptorTest {

    private static final String CLIENT_IP = "203.0.113.10";
    private static final List<String> RATE_LIMIT_KEYS = List.of("rate_limit:" + CLIENT_IP);

    @Mock
    private StringRedisTemplate redisTemplate;

    private RateLimiterInterceptor interceptor;

    @BeforeEach
    void setUp() {
        interceptor = new RateLimiterInterceptor(redisTemplate);
    }

    @Test
    @DisplayName("Should allow request via atomic Lua script when request count is within limit")
    void shouldAllowRequestWhenCountIsWithinLimit() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/webhook");
        request.setRemoteAddr(CLIENT_IP);
        MockHttpServletResponse response = new MockHttpServletResponse();

        when(redisTemplate.execute(
                ArgumentMatchers.<RedisScript<Long>>any(),
                eq(RATE_LIMIT_KEYS),
                eq("60")))
                .thenReturn(1L);

        boolean allowed = interceptor.preHandle(request, response, new Object());

        assertTrue(allowed);
        assertNotEquals(429, response.getStatus());
        verify(redisTemplate, times(1)).execute(
                ArgumentMatchers.<RedisScript<Long>>any(),
                eq(RATE_LIMIT_KEYS),
                eq("60"));
        verify(redisTemplate, never()).opsForValue();
    }

    @Test
    @DisplayName("Should allow request at the exact limit boundary (count == 60)")
    void shouldAllowRequestAtExactLimitBoundary() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/webhook");
        request.setRemoteAddr(CLIENT_IP);
        MockHttpServletResponse response = new MockHttpServletResponse();

        when(redisTemplate.execute(
                ArgumentMatchers.<RedisScript<Long>>any(),
                eq(RATE_LIMIT_KEYS),
                eq("60")))
                .thenReturn(60L);

        boolean allowed = interceptor.preHandle(request, response, new Object());

        assertTrue(allowed);
        assertNotEquals(429, response.getStatus());
    }

    @Test
    @DisplayName("Should return false and HTTP 429 when request count exceeds limit (count > 60)")
    void shouldRejectRequestWith429WhenCountExceedsLimit() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/webhook");
        request.setRemoteAddr(CLIENT_IP);
        MockHttpServletResponse response = new MockHttpServletResponse();

        when(redisTemplate.execute(
                ArgumentMatchers.<RedisScript<Long>>any(),
                eq(RATE_LIMIT_KEYS),
                eq("60")))
                .thenReturn(61L);

        boolean allowed = interceptor.preHandle(request, response, new Object());

        assertFalse(allowed);
        assertEquals(429, response.getStatus());
        verify(redisTemplate, times(1)).execute(
                ArgumentMatchers.<RedisScript<Long>>any(),
                eq(RATE_LIMIT_KEYS),
                eq("60"));
        verify(redisTemplate, never()).opsForValue();
    }

    @Test
    @DisplayName("Should fail-open and return true without HTTP 500 when Redis throws an exception")
    void shouldFailOpenWhenRedisThrowsException() {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/admin/sync");
        request.setRemoteAddr(CLIENT_IP);
        MockHttpServletResponse response = new MockHttpServletResponse();

        when(redisTemplate.execute(
                ArgumentMatchers.<RedisScript<Long>>any(),
                eq(RATE_LIMIT_KEYS),
                eq("60")))
                .thenThrow(new RuntimeException("Redis connection lost"));

        boolean allowed = assertDoesNotThrow(() -> interceptor.preHandle(request, response, new Object()));

        assertTrue(allowed);
        assertNotEquals(500, response.getStatus());
        assertNotEquals(429, response.getStatus());
    }

    @Test
    @DisplayName("Should fail-open without leaking Redis credentials or URLs in logs")
    void shouldNotLeakRedisSecretsInLogsWhenFailingOpen() {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/webhook");
        request.setRemoteAddr(CLIENT_IP);
        MockHttpServletResponse response = new MockHttpServletResponse();

        when(redisTemplate.execute(
                ArgumentMatchers.<RedisScript<Long>>any(),
                eq(RATE_LIMIT_KEYS),
                eq("60")))
                .thenThrow(new RuntimeException("redis://default:secret_pass@host:6379"));

        Logger interceptorLogger = (Logger) LoggerFactory.getLogger(RateLimiterInterceptor.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        interceptorLogger.addAppender(logAppender);

        boolean allowed;
        try {
            allowed = assertDoesNotThrow(() -> interceptor.preHandle(request, response, new Object()));
        } finally {
            interceptorLogger.detachAppender(logAppender);
            logAppender.stop();
        }

        assertTrue(allowed);
        assertLogsDoNotContain(logAppender.list, List.of("secret_pass", "redis://"));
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
