package com.livefolio.backend.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.List;

/**
 * Interceptor para limitar requisições usando script Lua atômico no Redis (com fail-open).
 */
@Component
public class RateLimiterInterceptor implements HandlerInterceptor {

    private static final Logger log = LoggerFactory.getLogger(RateLimiterInterceptor.class);
    private static final int LIMIT = 60;
    private static final String WINDOW_SECONDS = "60";
    private static final DefaultRedisScript<Long> RATE_LIMIT_SCRIPT;

    static {
        RATE_LIMIT_SCRIPT = new DefaultRedisScript<>();
        RATE_LIMIT_SCRIPT.setScriptText(
                "local current = redis.call('INCR', KEYS[1])\n" +
                "if current == 1 or redis.call('TTL', KEYS[1]) < 0 then\n" +
                "    redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))\n" +
                "end\n" +
                "return current"
        );
        RATE_LIMIT_SCRIPT.setResultType(Long.class);
    }

    private final StringRedisTemplate redisTemplate;

    public RateLimiterInterceptor(StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        String ip = request.getRemoteAddr();
        String key = "rate_limit:" + ip;

        try {
            Long count = redisTemplate.execute(RATE_LIMIT_SCRIPT, List.of(key), WINDOW_SECONDS);
            if (count != null && count > LIMIT) {
                response.setStatus(429);
                response.getWriter().write("Rate limit exceeded");
                return false;
            }
        } catch (Exception e) {
            log.warn("Rate limiter failed open for ip={} ({})", ip, e.getClass().getSimpleName());
        }

        return true;
    }
}
