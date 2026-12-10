package com.livefolio.backend.service;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.IThrowableProxy;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.livefolio.backend.domain.GithubEvent;
import com.livefolio.backend.repository.GithubEventRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestTemplate;

import java.lang.reflect.Method;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GitHubSyncServiceTest {

    @Mock
    private GithubEventRepository repository;

    @Mock
    private RedisProjectionService projectionService;

    @Mock
    private RestTemplate restTemplate;

    @Mock
    private PlatformTransactionManager transactionManager;

    private ObjectMapper objectMapper;
    private TransactionTemplate transactionTemplate;
    private GitHubSyncService syncService;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        lenient().when(transactionManager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        transactionTemplate = new TransactionTemplate(transactionManager);
        syncService = new GitHubSyncService(
                repository,
                projectionService,
                objectMapper,
                restTemplate,
                transactionTemplate,
                "TestUser",
                "fake-token"
        );
    }

    @Test
    @DisplayName("GitHubSyncService and syncEvents() must not hold @Transactional across GitHub HTTP calls")
    void shouldNotBeAnnotatedWithTransactional() throws NoSuchMethodException {
        assertFalse(GitHubSyncService.class.isAnnotationPresent(Transactional.class),
                "GitHubSyncService class must not be annotated with @Transactional");
        assertFalse(GitHubSyncService.class.isAnnotationPresent(jakarta.transaction.Transactional.class),
                "GitHubSyncService class must not be annotated with jakarta.transaction.Transactional");

        Method syncEventsMethod = GitHubSyncService.class.getDeclaredMethod("syncEvents");
        assertFalse(syncEventsMethod.isAnnotationPresent(Transactional.class),
                "GitHubSyncService.syncEvents() must not be annotated with @Transactional");
        assertFalse(syncEventsMethod.isAnnotationPresent(jakarta.transaction.Transactional.class),
                "GitHubSyncService.syncEvents() must not be annotated with jakarta.transaction.Transactional");
    }

    @Test
    @DisplayName("Should fetch new PushEvent, persist inside TransactionTemplate, save, and update projections")
    void shouldSaveNewPushEventInsideTransaction() throws Exception {
        String mockGithubResponse = """
                [
                  {
                    "type": "PushEvent",
                    "repo": { "name": "TestUser/repo" },
                    "actor": { "login": "TestUser" },
                    "payload": {
                      "ref": "refs/heads/main",
                      "head": "abc123sha",
                      "commits": [
                        { "message": "First commit" }
                      ]
                    }
                  }
                ]
                """;

        when(restTemplate.exchange(
                eq("https://api.github.com/users/TestUser/events/public?per_page=100"),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenReturn(ResponseEntity.ok(mockGithubResponse));
        when(repository.existsByCommit("abc123sha")).thenReturn(false);

        SyncResult result = syncService.syncEvents();

        assertNotNull(result);
        assertTrue(result.success());
        assertEquals(1, result.added());
        assertEquals(0, result.updated());

        verify(transactionManager, atLeastOnce()).getTransaction(any());
        verify(transactionManager, atLeastOnce()).commit(any());

        ArgumentCaptor<GithubEvent> captor = ArgumentCaptor.forClass(GithubEvent.class);
        verify(repository, times(1)).save(captor.capture());
        verify(repository, never()).updateByCommit(anyString(), anyString(), anyString(), anyString(), anyString(), anyString());

        GithubEvent savedEvent = captor.getValue();
        assertEquals("TestUser/repo", savedEvent.getRepo());
        assertEquals("TestUser", savedEvent.getAuthor());
        assertEquals("refs/heads/main", savedEvent.getBranch());
        assertEquals("abc123sha", objectMapper.readTree(savedEvent.getPayload()).path("payload").path("head").asText());

        verify(projectionService, times(1))
                .updateProjections(eq("push"), eq("TestUser/repo"), eq("TestUser"), eq("refs/heads/main"), anyString());
    }

    @Test
    @DisplayName("Should update existing PushEvent via updateByCommit without calling save")
    void shouldUpdateExistingPushEventWithoutCallingSave() {
        String mockGithubResponse = """
                [
                  {
                    "type": "PushEvent",
                    "repo": { "name": "TestUser/repo" },
                    "actor": { "login": "TestUser" },
                    "payload": {
                      "ref": "refs/heads/main",
                      "head": "existing-sha-001",
                      "commits": [
                        { "message": "Updated commit" }
                      ]
                    }
                  }
                ]
                """;

        when(restTemplate.exchange(
                eq("https://api.github.com/users/TestUser/events/public?per_page=100"),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenReturn(ResponseEntity.ok(mockGithubResponse));
        when(repository.existsByCommit("existing-sha-001")).thenReturn(true);

        SyncResult result = syncService.syncEvents();

        assertNotNull(result);
        assertTrue(result.success());
        assertEquals(0, result.added());
        assertEquals(1, result.updated());

        verify(transactionManager, atLeastOnce()).getTransaction(any());
        verify(transactionManager, atLeastOnce()).commit(any());
        verify(repository, times(1))
                .updateByCommit(eq("existing-sha-001"), eq("push"), eq("TestUser/repo"), eq("TestUser"), eq("refs/heads/main"), anyString());
        verify(repository, never()).save(any());
        verify(projectionService, never()).updateProjections(anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    @DisplayName("Should fetch commit message from /repos/{repo}/commits/{sha} when commits array is empty and head is present")
    void shouldFetchCommitMessageWhenCommitsAreEmptyAndHeadIsPresent() throws Exception {
        String mockEventsResponse = """
                [
                  {
                    "type": "PushEvent",
                    "repo": { "name": "TestUser/livefolio" },
                    "actor": { "login": "TestUser" },
                    "payload": {
                      "ref": "refs/heads/main",
                      "head": "head-sha-999",
                      "commits": []
                    }
                  }
                ]
                """;
        String mockCommitResponse = """
                {
                  "sha": "head-sha-999",
                  "commit": {
                    "message": "feat: hydrate missing commit message"
                  }
                }
                """;

        when(restTemplate.exchange(
                eq("https://api.github.com/users/TestUser/events/public?per_page=100"),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenReturn(ResponseEntity.ok(mockEventsResponse));
        when(restTemplate.exchange(
                eq("https://api.github.com/repos/TestUser/livefolio/commits/head-sha-999"),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenReturn(ResponseEntity.ok(mockCommitResponse));
        when(repository.existsByCommit("head-sha-999")).thenReturn(false);

        SyncResult result = syncService.syncEvents();

        assertTrue(result.success());
        assertEquals(1, result.added());
        assertEquals(0, result.updated());

        verify(restTemplate, times(1)).exchange(
                eq("https://api.github.com/repos/TestUser/livefolio/commits/head-sha-999"),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class));

        ArgumentCaptor<GithubEvent> captor = ArgumentCaptor.forClass(GithubEvent.class);
        verify(repository, times(1)).save(captor.capture());

        String hydratedMessage = objectMapper.readTree(captor.getValue().getPayload())
                .path("payload")
                .path("commits")
                .path(0)
                .path("message")
                .asText();
        assertEquals("feat: hydrate missing commit message", hydratedMessage);
    }

    @Test
    @DisplayName("Should return SyncResult with success=false and never call repository.save when GitHub HTTP call fails")
    void shouldReturnFailureSyncResultWhenGithubHttpCallFails() {
        when(restTemplate.exchange(anyString(), eq(HttpMethod.GET), any(HttpEntity.class), eq(String.class)))
                .thenThrow(new RuntimeException("API indisponível"));

        SyncResult result = syncService.syncEvents();

        assertNotNull(result);
        assertFalse(result.success());
        assertEquals(0, result.added());
        assertEquals(0, result.updated());

        verify(repository, never()).save(any());
        verify(repository, never()).updateByCommit(anyString(), anyString(), anyString(), anyString(), anyString(), anyString());
        verifyNoInteractions(transactionManager);
    }

    @Test
    @DisplayName("Should not leak tokens or Redis URLs in logs when GitHub HTTP, commit hydration, or projections fail")
    void shouldNotLeakSensitiveDetailsInLogsWhenHttpHydrationOrProjectionFails() {
        String sensitiveError = "token=ghp_secret123 redis://default:secret_pass@host:6379";
        String mockEventsResponse = """
                [
                  {
                    "type": "PushEvent",
                    "repo": { "name": "TestUser/livefolio" },
                    "actor": { "login": "TestUser" },
                    "payload": {
                      "ref": "refs/heads/main",
                      "head": "sha-hydrate-err",
                      "commits": []
                    }
                  }
                ]
                """;

        Logger serviceLogger = (Logger) LoggerFactory.getLogger(GitHubSyncService.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        serviceLogger.addAppender(logAppender);

        try {
            // 1. Initial /events/public HTTP failure
            doThrow(new RuntimeException(sensitiveError))
                    .when(restTemplate)
                    .exchange(
                            eq("https://api.github.com/users/TestUser/events/public?per_page=100"),
                            eq(HttpMethod.GET),
                            any(HttpEntity.class),
                            eq(String.class));

            SyncResult initialFailure = syncService.syncEvents();
            assertFalse(initialFailure.success());

            // 2. Commit hydration failure + projection failure
            doReturn(ResponseEntity.ok(mockEventsResponse))
                    .when(restTemplate)
                    .exchange(
                            eq("https://api.github.com/users/TestUser/events/public?per_page=100"),
                            eq(HttpMethod.GET),
                            any(HttpEntity.class),
                            eq(String.class));
            doThrow(new RuntimeException(sensitiveError))
                    .when(restTemplate)
                    .exchange(
                            eq("https://api.github.com/repos/TestUser/livefolio/commits/sha-hydrate-err"),
                            eq(HttpMethod.GET),
                            any(HttpEntity.class),
                            eq(String.class));
            when(repository.existsByCommit("sha-hydrate-err")).thenReturn(false);
            doThrow(new RuntimeException(sensitiveError))
                    .when(projectionService)
                    .updateProjections(eq("push"), eq("TestUser/livefolio"), eq("TestUser"), eq("refs/heads/main"), anyString());

            SyncResult partialResult = syncService.syncEvents();
            assertTrue(partialResult.success());
        } finally {
            serviceLogger.detachAppender(logAppender);
            logAppender.stop();
        }

        assertLogsDoNotContain(logAppender.list, List.of("ghp_secret123", "secret_pass", "redis://"));
    }

    @Test
    @DisplayName("syncHistoricalCommits(int) must not be annotated with @Transactional")
    void syncHistoricalCommitsShouldNotBeAnnotatedWithTransactional() throws NoSuchMethodException {
        Method syncHistoricalMethod = GitHubSyncService.class.getDeclaredMethod("syncHistoricalCommits", int.class);
        assertFalse(syncHistoricalMethod.isAnnotationPresent(Transactional.class),
                "GitHubSyncService.syncHistoricalCommits(int) must not be annotated with @Transactional");
        assertFalse(syncHistoricalMethod.isAnnotationPresent(jakarta.transaction.Transactional.class),
                "GitHubSyncService.syncHistoricalCommits(int) must not be annotated with jakarta.transaction.Transactional");
    }

    @Test
    @DisplayName("Should fetch only active public repos, save real commit UTC date, and skip private or stale repos")
    void shouldFetchPublicActiveReposOnlySaveRealCommitDateAndSkipPrivateOrStaleRepos() throws Exception {
        String recentPushedAt = Instant.now().minus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS).toString();
        String stalePushedAt = Instant.now().minus(730, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS).toString();

        String reposResponse = """
                [
                  {
                    "full_name": "TestUser/active-public",
                    "private": false,
                    "pushed_at": "%s",
                    "default_branch": "main",
                    "language": "Java"
                  },
                  {
                    "full_name": "TestUser/private-repo",
                    "private": true,
                    "pushed_at": "%s",
                    "default_branch": "main",
                    "language": "Python"
                  },
                  {
                    "full_name": "TestUser/stale-repo",
                    "private": false,
                    "pushed_at": "%s",
                    "default_branch": "main"
                  }
                ]
                """.formatted(recentPushedAt, recentPushedAt, stalePushedAt);

        String commitsResponse = singleCommitJson("hist-sha-001", "feat: historical commit", "2026-06-15T14:30:00Z");

        stubPublicReposResponse(reposResponse);
        stubRepoCommitsResponse("TestUser/active-public", commitsResponse);
        when(repository.existsByCommit("hist-sha-001")).thenReturn(false);

        SyncResult result = syncService.syncHistoricalCommits(365);

        assertNotNull(result);
        assertTrue(result.success());
        assertEquals(1, result.added());
        assertEquals(0, result.updated());

        verify(restTemplate, never()).exchange(
                argThat((String url) -> url != null && (url.contains("TestUser/private-repo") || url.contains("TestUser/stale-repo"))),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class));

        verify(transactionManager, atLeastOnce()).getTransaction(any());
        verify(transactionManager, atLeastOnce()).commit(any());

        ArgumentCaptor<GithubEvent> captor = ArgumentCaptor.forClass(GithubEvent.class);
        verify(repository, times(1)).save(captor.capture());
        verify(repository, never()).updateByCommit(anyString(), anyString(), anyString(), anyString(), anyString(), anyString());

        GithubEvent savedEvent = captor.getValue();
        assertEquals("push", savedEvent.getEventType());
        assertEquals("TestUser/active-public", savedEvent.getRepo());
        assertEquals("TestUser", savedEvent.getAuthor());
        assertEquals("refs/heads/main", savedEvent.getBranch());
        assertEquals(LocalDateTime.of(2026, 6, 15, 14, 30, 0), savedEvent.getCreatedAt());

        JsonNode savedPayload = objectMapper.readTree(savedEvent.getPayload());
        assertEquals("2026-06-15T14:30:00Z", savedPayload.path("created_at").asText());
        assertEquals("hist-sha-001", savedPayload.path("after").asText());
        assertEquals("refs/heads/main", savedPayload.path("ref").asText());
        assertEquals("TestUser/active-public", savedPayload.path("repository").path("full_name").asText());
        assertEquals("Java", savedPayload.path("repository").path("language").asText());
        assertEquals("TestUser", savedPayload.path("sender").path("login").asText());
        assertEquals("hist-sha-001", savedPayload.path("head_commit").path("id").asText());
        assertEquals("feat: historical commit", savedPayload.path("head_commit").path("message").asText());
        assertEquals("2026-06-15T14:30:00Z", savedPayload.path("head_commit").path("timestamp").asText());
        assertEquals("hist-sha-001", savedPayload.path("commits").path(0).path("id").asText());
        assertEquals("feat: historical commit", savedPayload.path("commits").path(0).path("message").asText());
        assertEquals("2026-06-15T14:30:00Z", savedPayload.path("commits").path(0).path("timestamp").asText());
        assertEquals("hist-sha-001", savedPayload.path("payload").path("head").asText());
        assertEquals("feat: historical commit", savedPayload.path("payload").path("commits").path(0).path("message").asText());

        verify(projectionService, times(1))
                .updateProjections(eq("push"), eq("TestUser/active-public"), eq("TestUser"), eq("refs/heads/main"), anyString());
    }

    @Test
    @DisplayName("Should skip existing commits during historical sync without saving, updating, or projecting")
    void shouldSkipExistingCommitsDuringHistoricalSync() {
        String recentPushedAt = Instant.now().minus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS).toString();
        String reposResponse = """
                [
                  {
                    "full_name": "TestUser/active-public",
                    "private": false,
                    "pushed_at": "%s",
                    "default_branch": "main"
                  }
                ]
                """.formatted(recentPushedAt);

        String commitsResponse = singleCommitJson("dup-hist-sha", "chore: already synced", "2026-06-15T14:30:00Z");

        stubPublicReposResponse(reposResponse);
        stubRepoCommitsResponse("TestUser/active-public", commitsResponse);
        when(repository.existsByCommit("dup-hist-sha")).thenReturn(true);

        SyncResult result = syncService.syncHistoricalCommits(365);

        assertNotNull(result);
        assertTrue(result.success());
        assertEquals(0, result.added());
        assertEquals(0, result.updated());

        verify(repository, never()).save(any());
        verify(repository, never()).updateByCommit(anyString(), anyString(), anyString(), anyString(), anyString(), anyString());
        verify(projectionService, never()).updateProjections(anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    @DisplayName("Should continue historical sync when single repo errors and sanitize logs")
    void shouldContinueHistoricalSyncWhenSingleRepoReturnsErrorAndSanitizeLogs() {
        String recentPushedAt = Instant.now().minus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS).toString();
        String reposResponse = """
                [
                  {
                    "full_name": "TestUser/failing-repo",
                    "private": false,
                    "pushed_at": "%s",
                    "default_branch": "main"
                  },
                  {
                    "full_name": "TestUser/healthy-repo",
                    "private": false,
                    "pushed_at": "%s",
                    "default_branch": "main"
                  }
                ]
                """.formatted(recentPushedAt, recentPushedAt);

        String commitsResponse = singleCommitJson("hist-sha-002", "fix: second repo commit", "2026-06-16T10:00:00Z");

        stubPublicReposResponse(reposResponse);

        when(restTemplate.exchange(
                argThat((String url) -> url != null
                        && url.startsWith("https://api.github.com/repos/TestUser/failing-repo/commits?author=TestUser&since=")),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenThrow(new RuntimeException("409 Conflict token=ghp_secret123"));

        stubRepoCommitsResponse("TestUser/healthy-repo", commitsResponse);
        when(repository.existsByCommit("hist-sha-002")).thenReturn(false);

        Logger serviceLogger = (Logger) LoggerFactory.getLogger(GitHubSyncService.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        serviceLogger.addAppender(logAppender);

        SyncResult result;
        try {
            result = syncService.syncHistoricalCommits(365);
        } finally {
            serviceLogger.detachAppender(logAppender);
            logAppender.stop();
        }

        assertNotNull(result);
        assertTrue(result.success());
        assertEquals(1, result.added());
        assertEquals(0, result.updated());
        assertTrue(logAppender.list.stream().anyMatch(event -> event.getLevel() == Level.WARN),
                "Should log WARN when a single repository fails");
        assertLogsDoNotContain(logAppender.list, List.of("ghp_secret123"));
    }

    @Test
    @DisplayName("Should return failure without touching database and sanitize logs when repos list fails")
    void shouldReturnFailureWithoutTouchingDatabaseWhenReposListFails() {
        when(restTemplate.exchange(
                argThat((String url) -> url != null
                        && url.startsWith("https://api.github.com/users/TestUser/repos")),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenThrow(new RuntimeException("GitHub API failure token=ghp_secret123"));

        Logger serviceLogger = (Logger) LoggerFactory.getLogger(GitHubSyncService.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        serviceLogger.addAppender(logAppender);

        SyncResult result;
        try {
            result = syncService.syncHistoricalCommits(365);
        } finally {
            serviceLogger.detachAppender(logAppender);
            logAppender.stop();
        }

        assertNotNull(result);
        assertFalse(result.success());
        assertEquals(0, result.added());
        assertEquals(0, result.updated());

        verifyNoInteractions(transactionManager, repository);
        assertLogsDoNotContain(logAppender.list, List.of("ghp_secret123"));
    }

    @Test
    @DisplayName("Should stop across all repos and return failure when X-RateLimit-Remaining is low")
    void shouldStopAcrossAllReposAndReturnFailureWhenRateLimitIsLow() {
        String recentPushedAt = Instant.now().minus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS).toString();
        String reposResponse = """
                [
                  {
                    "full_name": "TestUser/repo-one",
                    "private": false,
                    "pushed_at": "%s",
                    "default_branch": "main"
                  },
                  {
                    "full_name": "TestUser/repo-two",
                    "private": false,
                    "pushed_at": "%s",
                    "default_branch": "main"
                  }
                ]
                """.formatted(recentPushedAt, recentPushedAt);

        HttpHeaders rateLimitHeaders = new HttpHeaders();
        rateLimitHeaders.add("X-RateLimit-Remaining", "5");
        String commitsResponse = singleCommitJson("rl-sha-001", "feat: commit before rate limit", "2026-06-15T14:30:00Z");

        stubPublicReposResponse(reposResponse);
        stubRepoCommitsResponse("TestUser/repo-one", ResponseEntity.ok().headers(rateLimitHeaders).body(commitsResponse));
        when(repository.existsByCommit("rl-sha-001")).thenReturn(false);

        SyncResult result = syncService.syncHistoricalCommits(365);

        verify(restTemplate, never()).exchange(
                argThat((String url) -> url != null && url.contains("TestUser/repo-two")),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class));
        verify(repository, times(1)).save(any(GithubEvent.class));
        assertFalse(result.success());
        assertEquals(1, result.added());
    }

    private void stubPublicReposResponse(String reposJson) {
        when(restTemplate.exchange(
                argThat((String url) -> url != null && (
                        url.equals("https://api.github.com/users/TestUser/repos?sort=pushed&per_page=100&type=owner")
                                || url.equals("https://api.github.com/users/TestUser/repos?sort=pushed&per_page=100&type=owner&page=1"))),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenReturn(ResponseEntity.ok(reposJson));
    }

    private void stubRepoCommitsResponse(String repoFullName, String commitsJson) {
        stubRepoCommitsResponse(repoFullName, ResponseEntity.ok(commitsJson));
    }

    private void stubRepoCommitsResponse(String repoFullName, ResponseEntity<String> page1Response) {
        String prefix = "https://api.github.com/repos/" + repoFullName + "/commits?author=TestUser&since=";
        when(restTemplate.exchange(
                argThat((String url) -> url != null && url.startsWith(prefix) && url.contains("per_page=100&page=1")),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenReturn(page1Response);

        lenient().when(restTemplate.exchange(
                argThat((String url) -> url != null && url.startsWith(prefix) && url.contains("page=2")),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                eq(String.class)))
                .thenReturn(ResponseEntity.ok("[]"));
    }

    private static String singleCommitJson(String sha, String message, String timestampIso) {
        return """
                [
                  {
                    "sha": "%s",
                    "commit": {
                      "message": "%s",
                      "committer": {
                        "date": "%s"
                      }
                    },
                    "author": {
                      "login": "TestUser"
                    }
                  }
                ]
                """.formatted(sha, message, timestampIso);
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
