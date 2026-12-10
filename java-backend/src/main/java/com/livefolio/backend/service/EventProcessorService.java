package com.livefolio.backend.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.livefolio.backend.domain.GithubEvent;
import com.livefolio.backend.repository.GithubEventRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Serviço responsável por processar as regras de negócio dos eventos recebidos.
 */
@Service
public class EventProcessorService {

    private static final Logger log = LoggerFactory.getLogger(EventProcessorService.class);

    private final GithubEventRepository repository;
    private final RedisProjectionService projectionService;
    private final ObjectMapper objectMapper;

    public EventProcessorService(
            GithubEventRepository repository,
            RedisProjectionService projectionService,
            ObjectMapper objectMapper) {
        this.repository = repository;
        this.projectionService = projectionService;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public void process(String eventType, String rawPayload) {
        if (!"push".equals(eventType)) {
            log.debug("Ignoring non-push event: {}", eventType);
            return;
        }

        JsonNode data;
        try {
            data = objectMapper.readTree(rawPayload);
        } catch (JsonProcessingException e) {
            log.error("Failed to parse GitHub push payload ({})", e.getClass().getSimpleName());
            throw new IllegalArgumentException("Invalid GitHub event payload");
        }

        String sha = textOrNull(data.path("after"));
        if (sha == null) {
            sha = textOrNull(data.path("head_commit").path("id"));
        }

        if (sha != null && repository.existsByCommit(sha)) {
            log.info("Skipping duplicate push event for commit {}", sha);
            return;
        }

        String repo = textOrDefault(data.path("repository").path("full_name"), "unknown");
        String author = textOrNull(data.path("sender").path("login"));
        if (author == null) {
            author = textOrDefault(data.path("pusher").path("name"), "unknown");
        }
        String branch = textOrDefault(data.path("ref"), "unknown");

        GithubEvent event = new GithubEvent(eventType, repo, author, branch, rawPayload);
        repository.save(event);
        log.info("Saved push event to PostgreSQL: repo={}, author={}, branch={}", repo, author, branch);

        try {
            projectionService.updateProjections(eventType, repo, author, branch, rawPayload);
        } catch (Exception e) {
            log.warn("Failed to update Redis projections for repo={} branch={} ({})",
                    repo, branch, e.getClass().getSimpleName());
        }
    }

    private static String textOrNull(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) {
            return null;
        }
        String text = node.asText();
        return text.isBlank() ? null : text;
    }

    private static String textOrDefault(JsonNode node, String defaultValue) {
        String text = textOrNull(node);
        return text != null ? text : defaultValue;
    }
}
