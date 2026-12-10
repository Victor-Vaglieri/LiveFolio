package com.livefolio.backend.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.livefolio.backend.domain.GithubEvent;
import com.livefolio.backend.repository.GithubEventRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestTemplate;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Serviço de Sincronização com o GitHub (sem @Transactional de longa duração durante chamadas HTTP).
 */
@Service
public class GitHubSyncService {

    private static final Logger log = LoggerFactory.getLogger(GitHubSyncService.class);
    private static final int REPOS_PAGE_SIZE = 100;
    private static final int MAX_COMMIT_PAGES_PER_REPO = 5;
    private static final int MIN_RATE_LIMIT_REMAINING = 5;

    private final GithubEventRepository repository;
    private final RedisProjectionService projectionService;
    private final ObjectMapper objectMapper;
    private final RestTemplate restTemplate;
    private final TransactionTemplate transactionTemplate;
    private final String username;
    private final String token;

    public GitHubSyncService(
            GithubEventRepository repository,
            RedisProjectionService projectionService,
            ObjectMapper objectMapper,
            RestTemplate restTemplate,
            TransactionTemplate transactionTemplate,
            @Value("${GITHUB_USERNAME:Victor-Vaglieri}") String username,
            @Value("${GITHUB_TOKEN:}") String token) {
        this.repository = repository;
        this.projectionService = projectionService;
        this.objectMapper = objectMapper;
        this.restTemplate = restTemplate;
        this.transactionTemplate = transactionTemplate;
        this.username = username;
        this.token = token;
    }

    public SyncResult syncEvents() {
        log.info("Starting GitHub historical events sync for user {}", username);

        String url = "https://api.github.com/users/" + username + "/events/public?per_page=100";
        HttpEntity<Void> entity = new HttpEntity<>(buildGithubHeaders());

        JsonNode events;
        try {
            ResponseEntity<String> response = restTemplate.exchange(url, HttpMethod.GET, entity, String.class);
            if (!response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
                log.error("GitHub API returned non-success status {} for user {}",
                        response.getStatusCode(), username);
                return new SyncResult(false, 0, 0, "Failed to sync GitHub events");
            }
            events = objectMapper.readTree(response.getBody());
            if (!events.isArray()) {
                log.error("GitHub API returned non-array payload for user {}", username);
                return new SyncResult(false, 0, 0, "Failed to sync GitHub events");
            }
        } catch (Exception e) {
            log.error("Failed to fetch or parse GitHub events for user {} ({})",
                    username, e.getClass().getSimpleName());
            return new SyncResult(false, 0, 0, "Failed to sync GitHub events");
        }

        List<PreparedPushEvent> preparedEvents = preparePushEvents(events, entity);

        int added = 0;
        int updated = 0;
        List<PreparedPushEvent> newlyAdded = new ArrayList<>();

        for (PreparedPushEvent item : preparedEvents) {
            try {
                Boolean isNew = transactionTemplate.execute(status -> {
                    if (item.sha() != null && repository.existsByCommit(item.sha())) {
                        repository.updateByCommit(
                                item.sha(),
                                "push",
                                item.repo(),
                                item.author(),
                                item.branch(),
                                item.rawPayload()
                        );
                        return Boolean.FALSE;
                    }
                    GithubEvent newEvent = new GithubEvent(
                            "push",
                            item.repo(),
                            item.author(),
                            item.branch(),
                            item.rawPayload()
                    );
                    repository.save(newEvent);
                    return Boolean.TRUE;
                });

                if (Boolean.TRUE.equals(isNew)) {
                    added++;
                    newlyAdded.add(item);
                } else {
                    updated++;
                }
            } catch (Exception e) {
                log.error("Failed to persist synced GitHub event for repo={} sha={} ({})",
                        item.repo(), item.sha(), e.getClass().getSimpleName());
                return new SyncResult(false, added, updated, "Failed to sync GitHub events");
            }
        }

        for (PreparedPushEvent item : newlyAdded) {
            try {
                projectionService.updateProjections(
                        "push",
                        item.repo(),
                        item.author(),
                        item.branch(),
                        item.rawPayload()
                );
            } catch (Exception e) {
                log.warn("Failed to update Redis projections during sync for repo={} ({})",
                        item.repo(), e.getClass().getSimpleName());
            }
        }

        String summary = "Sync completed successfully: " + added + " added, " + updated + " updated";
        log.info("GitHub sync finished for user {}: {} added, {} updated", username, added, updated);
        return new SyncResult(true, added, updated, summary);
    }

    public SyncResult syncHistoricalCommits(int days) {
        Instant sinceInstant = Instant.now().minus(days, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        String sinceIso = DateTimeFormatter.ISO_INSTANT.format(sinceInstant);
        HttpEntity<Void> entity = new HttpEntity<>(buildGithubHeaders());

        List<PublicRepo> activePublicRepos = new ArrayList<>();
        boolean rateLimitExceeded = false;
        int repoPage = 1;
        while (true) {
            String reposUrl = "https://api.github.com/users/" + username
                    + "/repos?sort=pushed&per_page=100&type=owner&page=" + repoPage;
            ResponseEntity<String> reposResponse;
            JsonNode reposArray;
            try {
                reposResponse = restTemplate.exchange(reposUrl, HttpMethod.GET, entity, String.class);
                if (!reposResponse.getStatusCode().is2xxSuccessful() || reposResponse.getBody() == null) {
                    if (repoPage == 1) {
                        log.error("Failed to fetch repositories for user {} (status={})",
                                username, reposResponse.getStatusCode());
                        return new SyncResult(false, 0, 0, "Failed to sync GitHub historical commits");
                    }
                    log.warn("Failed to fetch repositories page {} for user {} (status={})",
                            repoPage, username, reposResponse.getStatusCode());
                    break;
                }
                reposArray = objectMapper.readTree(reposResponse.getBody());
                if (!reposArray.isArray()) {
                    if (repoPage == 1) {
                        log.error("Failed to fetch repositories for user {} (NonArrayPayload)", username);
                        return new SyncResult(false, 0, 0, "Failed to sync GitHub historical commits");
                    }
                    log.warn("Non-array repositories response on page {} for user {}", repoPage, username);
                    break;
                }
            } catch (Exception e) {
                if (repoPage == 1) {
                    log.error("Failed to fetch repositories for user {} ({})",
                            username, e.getClass().getSimpleName());
                    return new SyncResult(false, 0, 0, "Failed to sync GitHub historical commits");
                }
                log.warn("Failed to fetch repositories page {} for user {} ({})",
                        repoPage, username, e.getClass().getSimpleName());
                break;
            }

            for (JsonNode repoNode : reposArray) {
                if (repoNode.path("private").asBoolean(false)) {
                    continue;
                }
                Instant pushedAt = parseInstantOrNull(textOrNull(repoNode.path("pushed_at")));
                if (pushedAt == null || pushedAt.isBefore(sinceInstant)) {
                    continue;
                }
                String fullName = textOrNull(repoNode.path("full_name"));
                if (fullName == null) {
                    continue;
                }
                String defaultBranch = textOrDefault(repoNode.path("default_branch"), "main");
                String language = textOrNull(repoNode.path("language"));
                activePublicRepos.add(new PublicRepo(fullName, defaultBranch, language));
            }

            if (isRateLimitLow(reposResponse.getHeaders())) {
                log.warn("GitHub rate limit low during repos listing for user={}", username);
                rateLimitExceeded = true;
                break;
            }

            if (reposArray.size() < REPOS_PAGE_SIZE) {
                break;
            }
            repoPage++;
        }

        List<PreparedHistoricalCommit> preparedCommits = new ArrayList<>();
        Set<String> seenShas = new HashSet<>();

        for (PublicRepo repo : activePublicRepos) {
            if (rateLimitExceeded) {
                break;
            }
            for (int page = 1; page <= MAX_COMMIT_PAGES_PER_REPO; page++) {
                String commitsUrl = "https://api.github.com/repos/" + repo.fullName()
                        + "/commits?author=" + username
                        + "&since=" + sinceIso
                        + "&per_page=100&page=" + page;
                try {
                    ResponseEntity<String> commitsResponse = restTemplate.exchange(
                            commitsUrl, HttpMethod.GET, entity, String.class);
                    if (!commitsResponse.getStatusCode().is2xxSuccessful() || commitsResponse.getBody() == null) {
                        log.warn("Failed to fetch historical commits for repo={} page={} (status={})",
                                repo.fullName(), page, commitsResponse.getStatusCode());
                        break;
                    }

                    JsonNode commitsArray = objectMapper.readTree(commitsResponse.getBody());
                    if (!commitsArray.isArray()) {
                        break;
                    }

                    for (JsonNode commitItem : commitsArray) {
                        String sha = textOrNull(commitItem.path("sha"));
                        if (sha == null || !seenShas.add(sha)) {
                            continue;
                        }
                        preparedCommits.add(buildHistoricalCommit(repo, commitItem, sha));
                    }

                    if (isRateLimitLow(commitsResponse.getHeaders())) {
                        log.warn("GitHub rate limit low during historical sync at repo={} page={}",
                                repo.fullName(), page);
                        rateLimitExceeded = true;
                        break;
                    }

                    if (commitsArray.isEmpty() || commitsArray.size() < REPOS_PAGE_SIZE) {
                        break;
                    }
                } catch (Exception e) {
                    log.warn("Failed to fetch historical commits for repo={} page={} ({})",
                            repo.fullName(), page, e.getClass().getSimpleName());
                    break;
                }
            }
        }

        int added = 0;
        List<PreparedHistoricalCommit> newlyAdded = new ArrayList<>();

        for (PreparedHistoricalCommit item : preparedCommits) {
            try {
                Boolean isNew = transactionTemplate.execute(status -> {
                    if (repository.existsByCommit(item.sha())) {
                        return Boolean.FALSE;
                    }
                    GithubEvent newEvent = new GithubEvent(
                            "push",
                            item.repo(),
                            item.author(),
                            item.branch(),
                            item.rawPayload(),
                            item.createdAt()
                    );
                    repository.save(newEvent);
                    return Boolean.TRUE;
                });

                if (Boolean.TRUE.equals(isNew)) {
                    added++;
                    newlyAdded.add(item);
                }
            } catch (Exception e) {
                log.error("Failed to persist historical GitHub commit for repo={} sha={} ({})",
                        item.repo(), item.sha(), e.getClass().getSimpleName());
                return new SyncResult(false, added, 0, "Failed to sync GitHub historical commits");
            }
        }

        newlyAdded.sort(Comparator.comparing(PreparedHistoricalCommit::createdAt));
        for (PreparedHistoricalCommit item : newlyAdded) {
            try {
                projectionService.updateProjections(
                        "push",
                        item.repo(),
                        item.author(),
                        item.branch(),
                        item.rawPayload()
                );
            } catch (Exception e) {
                log.warn("Failed to update Redis projections during historical sync for repo={} ({})",
                        item.repo(), e.getClass().getSimpleName());
            }
        }

        if (rateLimitExceeded) {
            log.warn("GitHub historical sync interrupted early due to rate limit (added={})", added);
            return new SyncResult(
                    false,
                    added,
                    0,
                    "Historical sync interrupted due to GitHub rate limit: " + added + " commits added"
            );
        }

        log.info("GitHub historical sync finished for user {}: {} commits added", username, added);
        return new SyncResult(true, added, 0, "Historical sync completed: " + added + " commits added");
    }

    private PreparedHistoricalCommit buildHistoricalCommit(PublicRepo repo, JsonNode commitItem, String sha) {
        String timestampRaw = firstNonNullText(
                commitItem.path("commit").path("committer").path("date"),
                commitItem.path("commit").path("author").path("date")
        );
        Instant commitInstant = parseInstantOrNull(timestampRaw);
        if (commitInstant == null) {
            commitInstant = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        }
        String commitTimestampIso = DateTimeFormatter.ISO_INSTANT.format(commitInstant);
        LocalDateTime commitCreatedAt = LocalDateTime.ofInstant(commitInstant, ZoneOffset.UTC);

        String commitAuthor = firstNonNullText(
                commitItem.path("author").path("login"),
                commitItem.path("commit").path("author").path("name")
        );
        if (commitAuthor == null) {
            commitAuthor = username;
        }

        String message = textOrDefault(commitItem.path("commit").path("message"), "No message found");
        String branch = "refs/heads/" + repo.defaultBranch();

        ObjectNode root = objectMapper.createObjectNode();
        root.put("created_at", commitTimestampIso);
        root.put("after", sha);
        root.put("ref", branch);

        ObjectNode repoObj = objectMapper.createObjectNode();
        repoObj.put("full_name", repo.fullName());
        if (repo.language() != null) {
            repoObj.put("language", repo.language());
        }
        root.set("repository", repoObj);

        ObjectNode senderObj = objectMapper.createObjectNode();
        senderObj.put("login", commitAuthor);
        root.set("sender", senderObj);

        ObjectNode headCommitObj = objectMapper.createObjectNode();
        headCommitObj.put("id", sha);
        headCommitObj.put("message", message);
        headCommitObj.put("timestamp", commitTimestampIso);
        root.set("head_commit", headCommitObj);

        ArrayNode topCommits = objectMapper.createArrayNode();
        ObjectNode topCommitItem = objectMapper.createObjectNode();
        topCommitItem.put("id", sha);
        topCommitItem.put("message", message);
        topCommitItem.put("timestamp", commitTimestampIso);
        topCommits.add(topCommitItem);
        root.set("commits", topCommits);

        ObjectNode innerPayload = objectMapper.createObjectNode();
        innerPayload.put("ref", branch);
        innerPayload.put("head", sha);
        ArrayNode innerCommits = objectMapper.createArrayNode();
        ObjectNode innerCommitItem = objectMapper.createObjectNode();
        innerCommitItem.put("sha", sha);
        innerCommitItem.put("message", message);
        innerCommits.add(innerCommitItem);
        innerPayload.set("commits", innerCommits);
        root.set("payload", innerPayload);

        return new PreparedHistoricalCommit(sha, repo.fullName(), commitAuthor, branch, root.toString(), commitCreatedAt);
    }

    private static boolean isRateLimitLow(HttpHeaders headers) {
        String remaining = headers.getFirst("X-RateLimit-Remaining");
        if (remaining == null || remaining.isBlank()) {
            return false;
        }
        try {
            return Integer.parseInt(remaining.trim()) <= MIN_RATE_LIMIT_REMAINING;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private HttpHeaders buildGithubHeaders() {
        HttpHeaders headers = new HttpHeaders();
        headers.set("User-Agent", "LiveFolio-App");
        if (token != null && !token.isEmpty()) {
            headers.set("Authorization", "Bearer " + token);
        }
        return headers;
    }

    private List<PreparedPushEvent> preparePushEvents(JsonNode events, HttpEntity<Void> entity) {
        List<PreparedPushEvent> prepared = new ArrayList<>();
        for (JsonNode event : events) {
            if (!"PushEvent".equals(event.path("type").asText())) {
                continue;
            }

            String repo = event.path("repo").path("name").asText();
            String author = event.path("actor").path("login").asText();
            String branch = event.path("payload").path("ref").asText("refs/heads/main");
            JsonNode payloadNode = event.path("payload");
            String sha = textOrNull(payloadNode.path("head"));

            if (payloadNode.path("commits").isEmpty() && sha != null && payloadNode instanceof ObjectNode payloadObject) {
                hydrateCommitMessage(repo, sha, entity, payloadObject);
            }

            prepared.add(new PreparedPushEvent(sha, repo, author, branch, event.toString()));
        }
        return prepared;
    }

    private void hydrateCommitMessage(
            String repo,
            String sha,
            HttpEntity<Void> entity,
            ObjectNode payloadObject) {
        try {
            String commitUrl = "https://api.github.com/repos/" + repo + "/commits/" + sha;
            ResponseEntity<String> commitResponse = restTemplate.exchange(
                    commitUrl, HttpMethod.GET, entity, String.class);
            if (commitResponse.getBody() == null) {
                return;
            }
            JsonNode commitData = objectMapper.readTree(commitResponse.getBody());
            String message = commitData.path("commit").path("message").asText("No message found");

            ObjectNode commitObj = objectMapper.createObjectNode();
            commitObj.put("message", message);
            ArrayNode commitsArray = objectMapper.createArrayNode();
            commitsArray.add(commitObj);
            payloadObject.set("commits", commitsArray);
        } catch (Exception e) {
            log.warn("Failed to fetch extra commit details for repo={} sha={} ({})",
                    repo, sha, e.getClass().getSimpleName());
        }
    }

    private static Instant parseInstantOrNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(value);
        } catch (Exception e) {
            return null;
        }
    }

    private static String firstNonNullText(JsonNode first, JsonNode second) {
        String value = textOrNull(first);
        return value != null ? value : textOrNull(second);
    }

    private static String textOrNull(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) {
            return null;
        }
        String value = node.asText();
        return value.isBlank() ? null : value;
    }

    private static String textOrDefault(JsonNode node, String defaultValue) {
        String value = textOrNull(node);
        return value != null ? value : defaultValue;
    }

    private record PreparedPushEvent(String sha, String repo, String author, String branch, String rawPayload) {
    }

    private record PublicRepo(String fullName, String defaultBranch, String language) {
    }

    private record PreparedHistoricalCommit(
            String sha,
            String repo,
            String author,
            String branch,
            String rawPayload,
            LocalDateTime createdAt) {
    }
}
