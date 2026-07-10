package com.livefolio.backend.repository;

import com.livefolio.backend.domain.GithubEvent;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.springframework.test.context.TestPropertySource;

/**
 * Testes para o Repositório de Eventos do GitHub.
 * 
 * O @DataJpaTest sobe apenas as configurações do Hibernate/JPA.
 * Replace.NONE impede que o Spring tente substituir o PostgreSQL por um banco em memória (H2).
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@TestPropertySource(properties = {
    "spring.datasource.hikari.data-source-properties.prepareThreshold=0"
})
class GithubEventRepositoryTest {

    @Autowired
    private GithubEventRepository repository;

    /**
     * Testa se o banco consegue verificar a existência de um evento via Native Query JSONB.
     */
    @Test
    void shouldCheckIfCommitExistsInJsonbPayload() {
        // Cria e salva um evento com um payload JSON estruturado
        String fakeSha = "12345abcde";
        String fakePayload = "{\"after\": \"12345abcde\", \"other_field\": \"value\"}";
        
        GithubEvent event = new GithubEvent("push", "TestUser/repo", "TestUser", "refs/heads/main", fakePayload);
        repository.save(event);

        // Testa a query nativa do PostgreSQL configurada no @Query
        boolean exists = repository.existsByCommit(fakeSha);
        boolean doesNotExist = repository.existsByCommit("nonexistent-sha");
        
        assertTrue(exists, "O repositório deveria encontrar o commit pelo JSONB payload");
        assertFalse(doesNotExist, "O repositório não deveria encontrar um commit falso");
    }
}
