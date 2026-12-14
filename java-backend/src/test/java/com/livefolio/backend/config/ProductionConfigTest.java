package com.livefolio.backend.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ProductionConfigTest {

    private static final Path APPLICATION_PROPERTIES = Path.of("src/main/resources/application.properties");
    private static final Path DOCKERFILE = Path.of("Dockerfile");
    private static final Path DOCKERIGNORE = Path.of(".dockerignore");
    private static final Path DOCKER_COMPOSE = Path.of("../docker-compose.yml");
    private static final Path SYNC_GITHUB_WORKFLOW = Path.of("../.github/workflows/sync-github.yml");

    private static final Pattern NUMERIC_OR_PLACEHOLDER_DEFAULT = Pattern.compile("^(?:\\$\\{[^:}]+:(\\d+)}|(\\d+))$");
    private static final Pattern FROM_INSTRUCTION = Pattern.compile("(?i)^FROM\\s+(.+)$");
    private static final Pattern USER_INSTRUCTION = Pattern.compile("(?i)^USER\\s+(\\S+).*$");
    private static final Pattern RUN_INSTRUCTION = Pattern.compile("(?i)^RUN\\s+(.+)$");
    private static final Pattern ENTRYPOINT_OR_CMD = Pattern.compile("(?i)^(?:CMD|ENTRYPOINT)\\s+(.+)$");
    private static final Pattern MVN_WORD = Pattern.compile("(?i)\\bmvn\\b");
    private static final Pattern BLIND_EXEC_CP = Pattern.compile("(?i)-exec\\s+cp\\b");
    private static final Pattern EXACT_ONE_JAR_BEFORE_CP = Pattern.compile("(?s)-eq\\s+1.*\\bcp\\b.*/app/app\\.jar");
    private static final Pattern BACKEND_BIND_MOUNT = Pattern.compile("(?i)(?:^|[\\s\"'-])(?:\\./)?java-backend:/app(?::[^\\s\"']+)?(?:[\"'\\s]|$)");

    @Test
    @DisplayName("application.properties should be hardened for Render 512Mi production deployment")
    void applicationPropertiesShouldMatchProductionRequirements() throws IOException {
        assertTrue(Files.exists(APPLICATION_PROPERTIES), "application.properties must exist");
        List<PropertyEntry> entries = readActiveProperties(APPLICATION_PROPERTIES);

        List<String> serverPorts = valuesForKey(entries, "server.port");
        assertEquals(1, serverPorts.size(), "server.port must be defined exactly once (no duplicate server.port=8080)");
        assertEquals("${PORT:8080}", serverPorts.get(0), "server.port must default to ${PORT:8080}");
        assertFalse(serverPorts.contains("8080"), "server.port must not have a static 8080 entry");

        List<String> showSqlValues = valuesForKey(entries, "spring.jpa.show-sql");
        assertEquals(1, showSqlValues.size(), "spring.jpa.show-sql must be defined once");
        assertEquals("${JPA_SHOW_SQL:false}", showSqlValues.get(0), "spring.jpa.show-sql must default to false via ${JPA_SHOW_SQL:false}");

        assertTrue(valuesForKey(entries, "spring.jpa.properties.hibernate.dialect").isEmpty(),
                "spring.jpa.properties.hibernate.dialect must be removed (deprecated in Hibernate 6)");

        List<String> redisRepoValues = valuesForKey(entries, "spring.data.redis.repositories.enabled");
        assertEquals(1, redisRepoValues.size(), "spring.data.redis.repositories.enabled must be defined");
        assertEquals("false", redisRepoValues.get(0), "spring.data.redis.repositories.enabled must be false");

        List<String> maxPoolValues = valuesForKey(entries, "spring.datasource.hikari.maximum-pool-size");
        assertEquals(1, maxPoolValues.size(), "spring.datasource.hikari.maximum-pool-size must be defined");
        Integer maxPoolDefault = extractNumericDefault(maxPoolValues.get(0));
        assertNotNull(maxPoolDefault, "spring.datasource.hikari.maximum-pool-size must define a numeric value or placeholder default (e.g. ${DB_POOL_MAX:5})");
        assertTrue(maxPoolDefault >= 1 && maxPoolDefault <= 5,
                "spring.datasource.hikari.maximum-pool-size default must be between 1 and 5, found: " + maxPoolDefault);

        List<String> minIdleValues = valuesForKey(entries, "spring.datasource.hikari.minimum-idle");
        assertEquals(1, minIdleValues.size(), "spring.datasource.hikari.minimum-idle must be defined");
        Integer minIdleDefault = extractNumericDefault(minIdleValues.get(0));
        assertNotNull(minIdleDefault, "spring.datasource.hikari.minimum-idle must define a numeric value or placeholder default");
        assertTrue(minIdleDefault >= 0 && minIdleDefault <= maxPoolDefault,
                "spring.datasource.hikari.minimum-idle default must be between 0 and maximum-pool-size (" + maxPoolDefault + ")");

        List<String> datasourceUrls = valuesForKey(entries, "spring.datasource.url");
        assertEquals(1, datasourceUrls.size(), "spring.datasource.url must be defined");
        assertTrue(datasourceUrls.get(0).contains("sslmode=${DB_SSLMODE:require}"),
                "spring.datasource.url must contain sslmode=${DB_SSLMODE:require}");

        List<String> ddlAutoValues = valuesForKey(entries, "spring.jpa.hibernate.ddl-auto");
        assertEquals(1, ddlAutoValues.size(), "spring.jpa.hibernate.ddl-auto must remain defined");
        assertEquals("${JPA_DDL_AUTO:validate}", ddlAutoValues.get(0),
                "spring.jpa.hibernate.ddl-auto must default to validate via ${JPA_DDL_AUTO:validate} in production");
    }

    @Test
    @DisplayName("Dockerfile should use multi-stage Maven build, non-root JRE runtime, and JVM RAM limits")
    void dockerfileShouldUseMultiStageNonRootJreWithMemoryLimits() throws IOException {
        assertTrue(Files.exists(DOCKERFILE), "java-backend/Dockerfile must exist");
        List<String> instructions = readDockerfileInstructions(DOCKERFILE);

        List<List<String>> stages = splitDockerfileStages(instructions);
        assertTrue(stages.size() >= 2, "Dockerfile must be multi-stage with at least 2 FROM instructions");

        List<String> builderStage = null;
        for (int i = 0; i < stages.size() - 1; i++) {
            List<String> stage = stages.get(i);
            String fromTarget = extractFromTarget(stage.get(0)).toLowerCase();
            boolean usesMavenImage = fromTarget.contains("maven");
            boolean runsMvnPackage = stage.stream()
                    .map(RUN_INSTRUCTION::matcher)
                    .filter(Matcher::matches)
                    .map(m -> m.group(1))
                    .anyMatch(cmd -> MVN_WORD.matcher(cmd).find() && cmd.toLowerCase().contains("package"));

            if (usesMavenImage && runsMvnPackage) {
                builderStage = stage;
                break;
            }
        }
        assertNotNull(builderStage, "Dockerfile must have a Maven builder stage executing mvn package");

        List<String> builderRunCommands = builderStage.stream()
                .map(RUN_INSTRUCTION::matcher)
                .filter(Matcher::matches)
                .map(m -> m.group(1))
                .toList();
        boolean usesBlindExecCp = builderRunCommands.stream()
                .anyMatch(cmd -> BLIND_EXEC_CP.matcher(cmd).find());
        assertFalse(usesBlindExecCp,
                "Builder stage must not use blind '-exec cp' to copy JARs (fails to guard against 0 or multiple JARs)");

        boolean validatesExactlyOneJarBeforeCopy = builderRunCommands.stream()
                .anyMatch(cmd -> EXACT_ONE_JAR_BEFORE_CP.matcher(cmd).find());
        assertTrue(validatesExactlyOneJarBeforeCopy,
                "Builder stage must explicitly validate exactly 1 executable JAR (-eq 1) before copying to /app/app.jar");

        List<String> finalStage = stages.get(stages.size() - 1);
        String finalFromTarget = extractFromTarget(finalStage.get(0)).toLowerCase();
        assertTrue(finalFromTarget.contains("jre"),
                "Final runtime stage must be based on a JRE image (e.g. eclipse-temurin:21-jre), found: " + finalFromTarget);
        assertFalse(finalFromTarget.contains("maven"),
                "Final runtime stage must not use a Maven image");

        String lastUser = null;
        for (String line : finalStage) {
            Matcher userMatcher = USER_INSTRUCTION.matcher(line);
            if (userMatcher.matches()) {
                lastUser = userMatcher.group(1).trim();
            }
        }
        assertNotNull(lastUser, "Final runtime stage must define a non-root USER");
        String userPrincipal = lastUser.split(":", 2)[0].trim().toLowerCase();
        assertFalse(userPrincipal.equals("root") || userPrincipal.equals("0"),
                "Final runtime stage USER must not be root, found: " + lastUser);

        String finalStageJoined = String.join("\n", finalStage);
        assertTrue(finalStageJoined.contains("MaxRAMPercentage"),
                "Final runtime stage must configure JVM MaxRAMPercentage");
        assertTrue(finalStageJoined.contains("ExitOnOutOfMemoryError"),
                "Final runtime stage must configure JVM ExitOnOutOfMemoryError");

        List<String> launchInstructions = finalStage.stream()
                .map(ENTRYPOINT_OR_CMD::matcher)
                .filter(Matcher::matches)
                .map(m -> m.group(1))
                .toList();
        assertFalse(launchInstructions.isEmpty(), "Final runtime stage must define CMD or ENTRYPOINT");
        for (String launch : launchInstructions) {
            assertFalse(MVN_WORD.matcher(launch).find(),
                    "Final CMD/ENTRYPOINT must not invoke mvn: " + launch);
            assertFalse(launch.toLowerCase().contains("spring-boot:run"),
                    "Final CMD/ENTRYPOINT must not use spring-boot:run: " + launch);
        }
    }

    @Test
    @DisplayName(".dockerignore should exist and ignore target and .env")
    void dockerignoreShouldExistAndIgnoreTargetAndEnv() throws IOException {
        assertTrue(Files.exists(DOCKERIGNORE), "java-backend/.dockerignore must exist");
        List<String> entries = Files.readAllLines(DOCKERIGNORE, StandardCharsets.UTF_8).stream()
                .map(String::trim)
                .filter(line -> !line.isEmpty() && !line.startsWith("#"))
                .toList();

        boolean ignoresTarget = entries.stream().anyMatch(ProductionConfigTest::matchesTargetIgnore);
        boolean ignoresEnv = entries.stream().anyMatch(ProductionConfigTest::matchesEnvIgnore);

        assertTrue(ignoresTarget, "java-backend/.dockerignore must ignore target");
        assertTrue(ignoresEnv, "java-backend/.dockerignore must ignore .env");
    }

    @Test
    @DisplayName("docker-compose.yml java-backend service should not bind-mount ./java-backend:/app")
    void dockerComposeShouldNotOverrideAppJarWithBindMount() throws IOException {
        assertTrue(Files.exists(DOCKER_COMPOSE), "Root docker-compose.yml must exist");
        List<String> lines = Files.readAllLines(DOCKER_COMPOSE, StandardCharsets.UTF_8);

        List<String> javaBackendBlock = extractComposeServiceBlock(lines, "java-backend");
        assertFalse(javaBackendBlock.isEmpty(), "docker-compose.yml must contain a java-backend service block");

        boolean hasAppBindMount = javaBackendBlock.stream()
                .map(ProductionConfigTest::stripYamlInlineComment)
                .filter(line -> !line.isBlank())
                .anyMatch(line -> BACKEND_BIND_MOUNT.matcher(line).find());

        assertFalse(hasAppBindMount,
                "java-backend service in docker-compose.yml must not mount ./java-backend:/app over /app/app.jar");
    }

    @Test
    @DisplayName("docker-compose.yml java-backend service should set JPA_DDL_AUTO=${JPA_DDL_AUTO:-update} for local bootstrap")
    void dockerComposeShouldConfigureLocalJpaDdlAutoFallback() throws IOException {
        assertTrue(Files.exists(DOCKER_COMPOSE), "Root docker-compose.yml must exist");
        List<String> lines = Files.readAllLines(DOCKER_COMPOSE, StandardCharsets.UTF_8);

        List<String> javaBackendBlock = extractComposeServiceBlock(lines, "java-backend");
        assertFalse(javaBackendBlock.isEmpty(), "docker-compose.yml must contain a java-backend service block");

        boolean setsLocalDdlAuto = javaBackendBlock.stream()
                .map(ProductionConfigTest::stripYamlInlineComment)
                .map(String::trim)
                .filter(line -> !line.isEmpty())
                .anyMatch(line -> line.equals("- JPA_DDL_AUTO=${JPA_DDL_AUTO:-update}")
                        || line.equals("JPA_DDL_AUTO: ${JPA_DDL_AUTO:-update}")
                        || line.equals("JPA_DDL_AUTO: \"${JPA_DDL_AUTO:-update}\"")
                        || line.equals("JPA_DDL_AUTO: '${JPA_DDL_AUTO:-update}'"));

        assertTrue(setsLocalDdlAuto,
                "java-backend service in docker-compose.yml must define JPA_DDL_AUTO=${JPA_DDL_AUTO:-update} in environment");
    }

    @Test
    @DisplayName("application.properties should configure Stage 2 forwarded headers, Redis stream, and startup sync")
    void applicationPropertiesShouldContainStage2ReliabilityConfig() throws IOException {
        assertTrue(Files.exists(APPLICATION_PROPERTIES), "application.properties must exist");
        List<PropertyEntry> entries = readActiveProperties(APPLICATION_PROPERTIES);

        List<String> forwardHeaders = valuesForKey(entries, "server.forward-headers-strategy");
        assertEquals(1, forwardHeaders.size(), "server.forward-headers-strategy must be defined once");
        assertEquals("framework", forwardHeaders.get(0),
                "server.forward-headers-strategy must be set to framework for reverse proxy IP resolution");

        List<String> pollTimeouts = valuesForKey(entries, "livefolio.redis.stream.poll-timeout-ms");
        assertEquals(1, pollTimeouts.size(), "livefolio.redis.stream.poll-timeout-ms must be defined once");
        assertEquals("${REDIS_STREAM_POLL_TIMEOUT_MS:10000}", pollTimeouts.get(0),
                "livefolio.redis.stream.poll-timeout-ms must be ${REDIS_STREAM_POLL_TIMEOUT_MS:10000}");
        Integer pollTimeoutDefault = extractNumericDefault(pollTimeouts.get(0));
        assertNotNull(pollTimeoutDefault, "livefolio.redis.stream.poll-timeout-ms must have a numeric default");
        assertTrue(pollTimeoutDefault >= 5000,
                "livefolio.redis.stream.poll-timeout-ms default must be >= 5000, found: " + pollTimeoutDefault);

        List<String> streamGroups = valuesForKey(entries, "livefolio.redis.stream.group");
        assertEquals(1, streamGroups.size(), "livefolio.redis.stream.group must be defined once");
        assertFalse(streamGroups.get(0).isBlank(), "livefolio.redis.stream.group must not be blank");

        List<String> streamMaxLens = valuesForKey(entries, "livefolio.redis.stream.max-len");
        assertEquals(1, streamMaxLens.size(), "livefolio.redis.stream.max-len must be defined once");
        Integer maxLenDefault = extractNumericDefault(streamMaxLens.get(0));
        assertNotNull(maxLenDefault,
                "livefolio.redis.stream.max-len must define a numeric value or placeholder default");
        assertTrue(maxLenDefault > 0, "livefolio.redis.stream.max-len default must be > 0, found: " + maxLenDefault);

        List<String> syncOnStartup = valuesForKey(entries, "livefolio.sync.on-startup");
        assertEquals(1, syncOnStartup.size(), "livefolio.sync.on-startup must be defined once");
        assertEquals("${GITHUB_SYNC_ON_STARTUP:true}", syncOnStartup.get(0),
                "livefolio.sync.on-startup must be ${GITHUB_SYNC_ON_STARTUP:true}");
    }

    @Test
    @DisplayName(".github/workflows/sync-github.yml should schedule and allow manual /admin/sync calls with retries")
    void syncGithubWorkflowShouldBeConfiguredForScheduledAndManualSync() throws IOException {
        assertTrue(Files.exists(SYNC_GITHUB_WORKFLOW), ".github/workflows/sync-github.yml must exist");

        String activeYaml = Files.readAllLines(SYNC_GITHUB_WORKFLOW, StandardCharsets.UTF_8).stream()
                .map(ProductionConfigTest::stripYamlInlineComment)
                .filter(line -> !line.isBlank())
                .reduce((a, b) -> a + "\n" + b)
                .orElse("");

        assertTrue(Pattern.compile("(?m)^\\s*schedule:\\s*$").matcher(activeYaml).find(),
                "sync-github.yml must configure a schedule trigger");
        assertTrue(Pattern.compile("(?m)^\\s*-\\s*cron:\\s*['\"]?[^'\"\\r\\n]+['\"]?\\s*$").matcher(activeYaml).find(),
                "sync-github.yml must define a cron expression under schedule");
        assertTrue(Pattern.compile("(?m)^\\s*workflow_dispatch:\\s*(?:\\{\\s*\\})?\\s*$").matcher(activeYaml).find(),
                "sync-github.yml must allow manual execution via workflow_dispatch");
        assertTrue(activeYaml.contains("/admin/sync"),
                "sync-github.yml must call the /admin/sync endpoint");
        assertTrue(Pattern.compile("(?i)Authorization:\\s*Bearer\\b").matcher(activeYaml).find(),
                "sync-github.yml must authenticate using Authorization: Bearer");
        assertTrue(activeYaml.contains("secrets."),
                "sync-github.yml must source credentials from GitHub Actions secrets.");
        assertTrue(activeYaml.contains("--retry"),
                "sync-github.yml curl command must configure --retry");
        assertTrue(activeYaml.contains("--max-time"),
                "sync-github.yml curl command must configure --max-time");
    }

    private static List<PropertyEntry> readActiveProperties(Path path) throws IOException {
        List<PropertyEntry> entries = new ArrayList<>();
        for (String rawLine : Files.readAllLines(path, StandardCharsets.UTF_8)) {
            String trimmed = rawLine.trim();
            if (trimmed.isEmpty() || trimmed.startsWith("#") || trimmed.startsWith("!")) {
                continue;
            }
            int eqIndex = trimmed.indexOf('=');
            if (eqIndex > 0) {
                String key = trimmed.substring(0, eqIndex).trim();
                String value = trimmed.substring(eqIndex + 1).trim();
                entries.add(new PropertyEntry(key, value));
            }
        }
        return entries;
    }

    private static List<String> valuesForKey(List<PropertyEntry> entries, String key) {
        return entries.stream()
                .filter(entry -> entry.key().equals(key))
                .map(PropertyEntry::value)
                .toList();
    }

    private static Integer extractNumericDefault(String value) {
        Matcher matcher = NUMERIC_OR_PLACEHOLDER_DEFAULT.matcher(value.trim());
        if (!matcher.matches()) {
            return null;
        }
        String digits = matcher.group(1) != null ? matcher.group(1) : matcher.group(2);
        return Integer.parseInt(digits);
    }

    private static List<String> readDockerfileInstructions(Path path) throws IOException {
        List<String> instructions = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        for (String rawLine : Files.readAllLines(path, StandardCharsets.UTF_8)) {
            String trimmed = rawLine.trim();
            if (trimmed.isEmpty() || trimmed.startsWith("#")) {
                continue;
            }
            if (trimmed.endsWith("\\")) {
                current.append(trimmed, 0, trimmed.length() - 1).append(' ');
            } else {
                current.append(trimmed);
                instructions.add(current.toString().trim());
                current.setLength(0);
            }
        }
        if (!current.isEmpty()) {
            instructions.add(current.toString().trim());
        }
        return instructions;
    }

    private static List<List<String>> splitDockerfileStages(List<String> instructions) {
        List<List<String>> stages = new ArrayList<>();
        List<String> currentStage = null;
        for (String instruction : instructions) {
            if (FROM_INSTRUCTION.matcher(instruction).matches()) {
                currentStage = new ArrayList<>();
                stages.add(currentStage);
            }
            if (currentStage != null) {
                currentStage.add(instruction);
            }
        }
        return stages;
    }

    private static String extractFromTarget(String fromInstruction) {
        Matcher matcher = FROM_INSTRUCTION.matcher(fromInstruction);
        assertTrue(matcher.matches(), "Expected FROM instruction: " + fromInstruction);
        return matcher.group(1).trim();
    }

    private static boolean matchesTargetIgnore(String entry) {
        return entry.equals("target")
                || entry.equals("target/")
                || entry.equals("/target")
                || entry.equals("/target/")
                || entry.equals("**/target")
                || entry.equals("**/target/")
                || entry.equals("target/**");
    }

    private static boolean matchesEnvIgnore(String entry) {
        return entry.equals(".env")
                || entry.equals("/.env")
                || entry.equals("**/.env")
                || entry.equals(".env*")
                || entry.equals("/.env*")
                || entry.equals("**/.env*");
    }

    private static List<String> extractComposeServiceBlock(List<String> lines, String serviceName) {
        List<String> block = new ArrayList<>();
        boolean inServices = false;
        boolean inTargetService = false;
        int serviceIndent = -1;

        for (String line : lines) {
            String trimmed = line.trim();
            if (trimmed.isEmpty() || trimmed.startsWith("#")) {
                continue;
            }
            int indent = leadingSpaces(line);
            if (!inServices) {
                if (indent == 0 && trimmed.equals("services:")) {
                    inServices = true;
                }
                continue;
            }
            if (indent == 0 && !trimmed.startsWith("-")) {
                break;
            }
            if (!inTargetService) {
                if (trimmed.equals(serviceName + ":")) {
                    inTargetService = true;
                    serviceIndent = indent;
                    block.add(line);
                }
            } else {
                if (indent <= serviceIndent) {
                    break;
                }
                block.add(line);
            }
        }
        return block;
    }

    private static int leadingSpaces(String line) {
        int count = 0;
        while (count < line.length() && line.charAt(count) == ' ') {
            count++;
        }
        return count;
    }

    private static String stripYamlInlineComment(String line) {
        int commentIdx = line.indexOf('#');
        return commentIdx >= 0 ? line.substring(0, commentIdx) : line;
    }

    private record PropertyEntry(String key, String value) {
    }
}
