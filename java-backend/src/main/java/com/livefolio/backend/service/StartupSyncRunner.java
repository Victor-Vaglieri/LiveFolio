package com.livefolio.backend.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.stereotype.Component;

/**
 * Dispara a sincronização inicial do GitHub em background após o startup sem bloquear a inicialização.
 */
@Component
@ConditionalOnProperty(name = "livefolio.sync.on-startup", havingValue = "true", matchIfMissing = true)
public class StartupSyncRunner implements ApplicationListener<ApplicationReadyEvent> {

    private static final Logger log = LoggerFactory.getLogger(StartupSyncRunner.class);

    private final GitHubSyncService gitHubSyncService;

    public StartupSyncRunner(GitHubSyncService gitHubSyncService) {
        this.gitHubSyncService = gitHubSyncService;
    }

    @Override
    public void onApplicationEvent(ApplicationReadyEvent event) {
        Thread.ofPlatform()
                .daemon(true)
                .name("startup-github-sync")
                .start(() -> {
                    try {
                        SyncResult result = gitHubSyncService.syncEvents();
                        if (result.success()) {
                            log.info("Startup GitHub sync completed (added={}, updated={})",
                                    result.added(), result.updated());
                        } else {
                            log.warn("Startup GitHub sync did not succeed (added={}, updated={})",
                                    result.added(), result.updated());
                        }
                    } catch (Exception e) {
                        log.warn("Startup GitHub sync failed ({})", e.getClass().getSimpleName());
                    }
                });
    }
}
