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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class EventProcessorServiceTest {

    @Mock
    private GithubEventRepository repository;
    
    @Mock
    private RedisProjectionService projectionService;
    
    private ObjectMapper objectMapper;

    @InjectMocks
    private EventProcessorService processorService;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        processorService = new EventProcessorService(repository, projectionService, objectMapper);
    }

    @Test
    @DisplayName("Should ignore non-push events completely")
    void shouldIgnoreNonPushEvents() {
        processorService.process("issues", "{}");
        
        verify(repository, never()).save(any());
        verify(projectionService, never()).updateProjections(anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    @DisplayName("Should extract fields from payload and save when event is push")
    void shouldProcessAndSavePushEvents() {
        String jsonPayload = """
                {
                  "ref": "refs/heads/main",
                  "repository": {
                    "full_name": "victor/livefolio"
                  },
                  "sender": {
                    "login": "victor"
                  }
                }
                """;

        processorService.process("push", jsonPayload);

        ArgumentCaptor<GithubEvent> captor = ArgumentCaptor.forClass(GithubEvent.class);
        verify(repository).save(captor.capture());

        GithubEvent savedEvent = captor.getValue();
        assertEquals("victor/livefolio", savedEvent.getRepo());
        assertEquals("victor", savedEvent.getAuthor());
        assertEquals("refs/heads/main", savedEvent.getBranch());
        assertEquals("push", savedEvent.getEventType());
    }
}
