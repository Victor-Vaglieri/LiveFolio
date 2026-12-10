package com.livefolio.backend.messaging;

import com.livefolio.backend.service.EventProcessorService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.stream.StreamListener;
import org.springframework.stereotype.Component;

/**
 * Fica escutando a fila no Redis em background com ACK manual.
 */
@Component
public class RedisStreamConsumerListener implements StreamListener<String, MapRecord<String, String, String>> {

    private static final Logger log = LoggerFactory.getLogger(RedisStreamConsumerListener.class);

    private final EventProcessorService eventProcessorService;
    private final StringRedisTemplate redisTemplate;
    private final String consumerGroup;

    @Value("${livefolio.redis.stream.key:github_events_stream}")
    private String defaultStreamKey = "github_events_stream";

    public RedisStreamConsumerListener(
            EventProcessorService eventProcessorService,
            StringRedisTemplate redisTemplate,
            @Value("${livefolio.redis.stream.group:livefolio-workers}") String consumerGroup) {
        this.eventProcessorService = eventProcessorService;
        this.redisTemplate = redisTemplate;
        this.consumerGroup = consumerGroup;
    }

    @Override
    public void onMessage(MapRecord<String, String, String> message) {
        String streamKey = message.getStream() != null ? message.getStream() : defaultStreamKey;
        String eventType = message.getValue().get("event_type");
        String payload = message.getValue().get("payload");

        if (eventType == null || payload == null) {
            log.warn("Mensagem malformada no stream {}: campos obrigatorios ausentes, id={}",
                    streamKey, message.getId());
            acknowledgeSafely(streamKey, message);
            return;
        }

        try {
            eventProcessorService.process(eventType, payload);
            redisTemplate.opsForStream().acknowledge(streamKey, consumerGroup, message.getId());
        } catch (Exception e) {
            log.error("Failed to process Redis stream message id={} on stream={} ({})",
                    message.getId(), streamKey, e.getClass().getSimpleName());
        }
    }

    private void acknowledgeSafely(String streamKey, MapRecord<String, String, String> message) {
        try {
            redisTemplate.opsForStream().acknowledge(streamKey, consumerGroup, message.getId());
        } catch (Exception e) {
            log.warn("Failed to acknowledge malformed stream message id={} on stream={} ({})",
                    message.getId(), streamKey, e.getClass().getSimpleName());
        }
    }
}
