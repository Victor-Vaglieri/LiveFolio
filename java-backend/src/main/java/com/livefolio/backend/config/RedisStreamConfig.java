package com.livefolio.backend.config;

import com.livefolio.backend.messaging.RedisStreamConsumerListener;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.event.EventListener;
import org.springframework.data.domain.Range;
import org.springframework.data.redis.connection.RedisConnection;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.connection.stream.Consumer;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.connection.stream.PendingMessage;
import org.springframework.data.redis.connection.stream.PendingMessages;
import org.springframework.data.redis.connection.stream.ReadOffset;
import org.springframework.data.redis.connection.stream.StreamOffset;
import org.springframework.data.redis.core.StreamOperations;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.stream.StreamMessageListenerContainer;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;

/**
 * Configuração do worker em background para consumir o Redis Stream com Consumer Group e recuperação da PEL.
 */
@Configuration
@EnableScheduling
public class RedisStreamConfig {

    private static final Logger log = LoggerFactory.getLogger(RedisStreamConfig.class);
    private static final int MAX_DELIVERY_ATTEMPTS = 5;
    private static final int PEL_BATCH_SIZE = 100;

    private final String streamKey;
    private final String group;
    private final String consumerName;
    private final long pollTimeoutMs;
    private final StringRedisTemplate redisTemplate;
    private final RedisStreamConsumerListener listener;

    public RedisStreamConfig(
            @Value("${livefolio.redis.stream.key:github_events_stream}") String streamKey,
            @Value("${livefolio.redis.stream.group:livefolio-workers}") String group,
            @Value("${livefolio.redis.stream.consumer-name:livefolio-consumer-1}") String consumerName,
            @Value("${livefolio.redis.stream.poll-timeout-ms:10000}") long pollTimeoutMs,
            StringRedisTemplate redisTemplate,
            RedisStreamConsumerListener listener) {
        this.streamKey = streamKey;
        this.group = group;
        this.consumerName = consumerName;
        this.pollTimeoutMs = pollTimeoutMs;
        this.redisTemplate = redisTemplate;
        this.listener = listener;
    }

    @Bean
    public StreamMessageListenerContainer<String, MapRecord<String, String, String>> streamMessageListenerContainer(
            RedisConnectionFactory factory) {
        ensureConsumerGroupExists(factory);

        StreamMessageListenerContainer.StreamMessageListenerContainerOptions<String, MapRecord<String, String, String>> options =
                StreamMessageListenerContainer.StreamMessageListenerContainerOptions.builder()
                        .pollTimeout(Duration.ofMillis(pollTimeoutMs))
                        .errorHandler(t -> log.error("Error in Redis stream listener container ({})", t.getClass().getSimpleName()))
                        .build();

        StreamMessageListenerContainer<String, MapRecord<String, String, String>> container =
                StreamMessageListenerContainer.create(factory, options);

        container.receive(
                Consumer.from(group, consumerName),
                StreamOffset.create(streamKey, ReadOffset.lastConsumed()),
                listener
        );
        container.start();

        return container;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void recoverPendingOnStartup() {
        recoverPending(Duration.ZERO);
    }

    @Scheduled(
            initialDelayString = "${livefolio.redis.stream.pel-recovery-interval-ms:300000}",
            fixedDelayString = "${livefolio.redis.stream.pel-recovery-interval-ms:300000}")
    public void recoverPendingScheduled() {
        recoverPending(Duration.ofMinutes(2));
    }

    private void ensureConsumerGroupExists(RedisConnectionFactory factory) {
        try (RedisConnection connection = factory.getConnection()) {
            connection.streamCommands().xGroupCreate(
                    streamKey.getBytes(StandardCharsets.UTF_8),
                    group,
                    ReadOffset.from("0-0"),
                    true
            );
            log.info("Created Redis stream consumer group '{}' on stream '{}'", group, streamKey);
        } catch (Exception e) {
            if (hasBusyGroupCause(e)) {
                log.debug("Redis stream consumer group '{}' already exists on stream '{}'", group, streamKey);
            } else {
                throw e;
            }
        }
    }

    private void recoverPending(Duration minIdle) {
        try {
            StreamOperations<String, String, String> streamOps = redisTemplate.opsForStream();
            PendingMessages pending = streamOps.pending(streamKey, group, Range.unbounded(), PEL_BATCH_SIZE);
            if (pending == null || pending.isEmpty()) {
                return;
            }

            for (PendingMessage entry : pending) {
                if (entry.getTotalDeliveryCount() >= MAX_DELIVERY_ATTEMPTS) {
                    log.warn("Discarding dead-letter stream message id={} on stream={} after {} deliveries",
                            entry.getId(), streamKey, entry.getTotalDeliveryCount());
                    streamOps.acknowledge(streamKey, group, entry.getId());
                    continue;
                }

                List<MapRecord<String, String, String>> claimed =
                        streamOps.claim(streamKey, group, consumerName, minIdle, entry.getId());
                if (claimed != null) {
                    for (MapRecord<String, String, String> record : claimed) {
                        listener.onMessage(record);
                    }
                }
            }
        } catch (Exception e) {
            log.warn("Failed to recover pending Redis stream entries for group '{}' ({})",
                    group, e.getClass().getSimpleName());
        }
    }

    private static boolean hasBusyGroupCause(Throwable throwable) {
        Throwable current = throwable;
        while (current != null) {
            String msg = current.getMessage();
            if (msg != null && msg.contains("BUSYGROUP")) {
                return true;
            }
            current = current.getCause();
        }
        return false;
    }
}
