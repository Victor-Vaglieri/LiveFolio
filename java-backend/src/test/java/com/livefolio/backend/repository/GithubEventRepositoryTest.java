package com.livefolio.backend.repository;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.livefolio.backend.domain.GithubEvent;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Integration tests for {@link GithubEventRepository} against an isolated PostgreSQL 16 Testcontainer.
 */
@DataJpaTest
@Testcontainers
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@TestPropertySource(properties = {
    "spring.datasource.hikari.data-source-properties.prepareThreshold=0"
})
class GithubEventRepositoryTest {

    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.jpa.hibernate.ddl-auto", "create-drop"::toString);
    }

    @Autowired
    private GithubEventRepository repository;

    @Autowired
    private EntityManager entityManager;

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void shouldRunAgainstIsolatedPostgresContainer() {
        assertTrue(postgres.isRunning(), "PostgreSQL Testcontainer must be running");
    }

    @Test
    void shouldCheckIfCommitExistsAcrossAllSupportedJsonbFormats() {
        String afterSha = "sha-after-111";
        String headCommitSha = "sha-head-commit-222";
        String payloadHeadSha = "sha-payload-head-333";

        repository.save(new GithubEvent(
                "PushEvent",
                "TestUser/repo-after",
                "TestUser",
                "main",
                "{\"after\": \"" + afterSha + "\", \"other_field\": \"value\"}"
        ));
        repository.save(new GithubEvent(
                "PushEvent",
                "TestUser/repo-head-commit",
                "TestUser",
                "main",
                "{\"head_commit\": {\"id\": \"" + headCommitSha + "\"}}"
        ));
        repository.save(new GithubEvent(
                "PushEvent",
                "TestUser/repo-payload-head",
                "TestUser",
                "main",
                "{\"payload\": {\"head\": \"" + payloadHeadSha + "\"}}"
        ));
        entityManager.flush();
        entityManager.clear();

        assertTrue(repository.existsByCommit(afterSha));
        assertTrue(repository.existsByCommit(headCommitSha));
        assertTrue(repository.existsByCommit(payloadHeadSha));
        assertFalse(repository.existsByCommit("nonexistent-sha"));
    }

    @Test
    void shouldUpdateMatchingEventByCommitWithoutAffectingOtherRecords() throws Exception {
        String targetSha = "sha-update-target-444";
        String otherSha = "sha-keep-intact-555";

        GithubEvent target = repository.save(new GithubEvent(
                "PushEvent",
                "TestUser/old-repo",
                "OldAuthor",
                "dev",
                "{\"head_commit\": {\"id\": \"" + targetSha + "\"}}"
        ));
        GithubEvent other = repository.save(new GithubEvent(
                "CreateEvent",
                "TestUser/other-repo",
                "OtherAuthor",
                "release",
                "{\"after\": \"" + otherSha + "\"}"
        ));
        entityManager.flush();
        entityManager.clear();

        String updatedPayload = "{\"payload\": {\"head\": \"" + targetSha + "\"}, \"updated\": true}";
        repository.updateByCommit(
                targetSha,
                "ReleaseEvent",
                "TestUser/new-repo",
                "NewAuthor",
                "main",
                updatedPayload
        );
        entityManager.flush();
        entityManager.clear();

        GithubEvent reloadedTarget = repository.findById(target.getId()).orElseThrow();
        assertEquals("ReleaseEvent", reloadedTarget.getEventType());
        assertEquals("TestUser/new-repo", reloadedTarget.getRepo());
        assertEquals("NewAuthor", reloadedTarget.getAuthor());
        assertEquals("main", reloadedTarget.getBranch());

        JsonNode expectedJson = objectMapper.readTree(updatedPayload);
        JsonNode actualJson = objectMapper.readTree(reloadedTarget.getPayload());
        assertEquals(expectedJson, actualJson);

        GithubEvent reloadedOther = repository.findById(other.getId()).orElseThrow();
        assertEquals("CreateEvent", reloadedOther.getEventType());
        assertEquals("TestUser/other-repo", reloadedOther.getRepo());
        assertEquals("OtherAuthor", reloadedOther.getAuthor());
        assertEquals("release", reloadedOther.getBranch());
        assertTrue(repository.existsByCommit(otherSha));
    }

    @Test
    void shouldSetCreatedAtInUtcViaPrePersistAndPreserveExplicitHistoricalTimestamp() {
        GithubEvent autoTimestampEvent = new GithubEvent(
                "PushEvent",
                "TestUser/auto-ts",
                "TestUser",
                "main",
                "{\"after\": \"sha-auto-ts-666\"}"
        );
        assertNull(autoTimestampEvent.getCreatedAt(), "createdAt should be null before persistence");

        LocalDateTime beforePersistUtc = LocalDateTime.now(ZoneOffset.UTC).minusSeconds(5);
        GithubEvent persistedAuto = repository.saveAndFlush(autoTimestampEvent);
        LocalDateTime afterPersistUtc = LocalDateTime.now(ZoneOffset.UTC).plusSeconds(5);

        assertNotNull(persistedAuto.getCreatedAt(), "createdAt must be populated by @PrePersist");
        assertFalse(persistedAuto.getCreatedAt().isBefore(beforePersistUtc),
                "createdAt should be >= UTC lower bound");
        assertFalse(persistedAuto.getCreatedAt().isAfter(afterPersistUtc),
                "createdAt should be <= UTC upper bound");
        assertTrue(Duration.between(beforePersistUtc, persistedAuto.getCreatedAt()).toMinutes() < 2);

        LocalDateTime historicalUtc = LocalDateTime.of(2023, 5, 10, 14, 30, 0);
        GithubEvent historicalEvent = new GithubEvent(
                "PushEvent",
                "TestUser/historical-ts",
                "TestUser",
                "main",
                "{\"after\": \"sha-historical-ts-777\"}",
                historicalUtc
        );
        GithubEvent persistedHistorical = repository.saveAndFlush(historicalEvent);
        entityManager.clear();

        GithubEvent reloadedHistorical = repository.findById(persistedHistorical.getId()).orElseThrow();
        assertEquals(historicalUtc, reloadedHistorical.getCreatedAt(),
                "6-argument constructor must preserve explicit historical createdAt timestamp");
    }
}
