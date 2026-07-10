package com.livefolio.backend.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.livefolio.backend.domain.GithubEvent;
import com.livefolio.backend.repository.GithubEventRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.client.RestTemplate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class GitHubSyncServiceTest {

    @Mock
    private GithubEventRepository repository;
    
    @Mock
    private RedisProjectionService projectionService;

    private ObjectMapper objectMapper;

    @Mock
    private RestTemplate restTemplate;

    @InjectMocks
    private GitHubSyncService syncService;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        
        // Re-injetando manualmente porque o ObjectMapper no Service não é um Mock, queremos o real
        syncService = new GitHubSyncService(repository, projectionService, objectMapper);
        
        // Substituindo o RestTemplate instanciado no construtor pelo nosso Mock
        ReflectionTestUtils.setField(syncService, "restTemplate", restTemplate);
        ReflectionTestUtils.setField(syncService, "username", "TestUser");
        ReflectionTestUtils.setField(syncService, "token", "fake-token");
    }

    @Test
    @DisplayName("Should fetch events from GitHub API and save new ones to repository")
    void shouldSuccessfullySynchronizeData() throws Exception {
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

        when(restTemplate.exchange(anyString(), eq(HttpMethod.GET), any(HttpEntity.class), eq(String.class)))
                .thenReturn(ResponseEntity.ok(mockGithubResponse));
        
        when(repository.existsByCommit("abc123sha")).thenReturn(false);

        String result = syncService.syncEvents();

        assertTrue(result.contains("[SUCESSO]"));
        assertTrue(result.contains("1 eventos novos adicionados"));

        ArgumentCaptor<GithubEvent> captor = ArgumentCaptor.forClass(GithubEvent.class);
        verify(repository).save(captor.capture());
        
        GithubEvent savedEvent = captor.getValue();
        assertEquals("TestUser/repo", savedEvent.getRepo());
        assertEquals("abc123sha", objectMapper.readTree(savedEvent.getPayload()).path("payload").path("head").asText());
    }

    @Test
    @DisplayName("Should gracefully handle and report errors when GitHub API call fails")
    void shouldHandleErrorsWhenDependencyFails() {
        when(restTemplate.exchange(anyString(), eq(HttpMethod.GET), any(HttpEntity.class), eq(String.class)))
                .thenThrow(new RuntimeException("API indisponível"));

        String result = syncService.syncEvents();

        assertTrue(result.contains("[ERRO]"));
        assertTrue(result.contains("API indisponível"));
        
        verify(repository, never()).save(any());
    }
}
