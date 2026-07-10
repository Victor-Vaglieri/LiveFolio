package com.livefolio.backend.controller;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.data.redis.core.StringRedisTemplate;
import com.livefolio.backend.service.GitHubSyncService;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = AdminController.class, properties = {"ADMIN_SECRET=super_secret"})
class AdminControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private GitHubSyncService gitHubSyncService;

    @MockBean
    private StringRedisTemplate stringRedisTemplate;

    @Test
    @DisplayName("Should return 200 OK and success message when authorization is valid")
    void shouldReturnSuccessWhenRequestIsValid() throws Exception {
        when(gitHubSyncService.syncEvents()).thenReturn("[SUCESSO] Importação finalizada! 5 eventos novos adicionados e 0 atualizados.");

        mockMvc.perform(post("/admin/sync")
                .header("Authorization", "Bearer super_secret")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("[SUCESSO] Importação finalizada! 5 eventos novos adicionados e 0 atualizados."));
    }

    @Test
    @DisplayName("Should return 401 Unauthorized when authorization token is invalid or missing")
    void shouldReturnErrorWhenRequestIsInvalid() throws Exception {
        mockMvc.perform(post("/admin/sync")
                .header("Authorization", "Bearer invalid_token")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Unauthorized"));
                
        mockMvc.perform(post("/admin/sync")
                .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isUnauthorized());
    }
}
