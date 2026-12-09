"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Trophy, Eye, AlertCircle, Loader2, CheckCircle2 } from "lucide-react";

interface MatchResult {
  id: string;
  title: string;
  file_name: string;
  match_count: number;
  matched_skills: string[];
}

interface Skill {
  id: string;
  name: string;
  search_terms: string[];
}

function CVMatchContent() {
  const searchParams = useSearchParams();
  const secret = searchParams.get("secret");

  const [allSkills, setAllSkills] = useState<Skill[]>([]);
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [textoVaga, setTextoVaga] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [extractNotice, setExtractNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!secret) return;
    fetch(`/api/skills?secret=${encodeURIComponent(secret)}`)
      .then((res) => {
        if (!res.ok) throw new Error("Falha ao carregar dicionário de skills.");
        return res.json();
      })
      .then((data) => {
        if (Array.isArray(data)) setAllSkills(data);
      })
      .catch(() => {
        setError("Não foi possível carregar as skills cadastradas.");
      });
  }, [secret]);

  const handleMatch = useCallback(
    async (skillIds: string[]) => {
      if (skillIds.length === 0) {
        setResults([]);
        setHasSearched(false);
        setError(null);
        return;
      }

      setIsLoading(true);
      setHasSearched(true);
      setError(null);
      try {
        const resposta = await fetch("/api/cv/match", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ skillIds, secret }),
        });
        if (!resposta.ok) {
          setError("Não foi possível processar o match de currículos.");
          return;
        }
        const dados = await resposta.json();
        if (Array.isArray(dados)) setResults(dados);
      } catch {
        setError("Erro de conexão ao processar o match.");
      } finally {
        setIsLoading(false);
      }
    },
    [secret]
  );

  useEffect(() => {
    handleMatch(selectedSkillIds);
  }, [selectedSkillIds, handleMatch]);

  const extrairSkills = () => {
    if (!textoVaga.trim()) return;

    const textoMinusculo = textoVaga.toLowerCase();
    const idsEncontrados = allSkills
      .filter((skill) => {
        const termos = skill.search_terms || [];
        return termos.some((term) => textoMinusculo.includes(term.toLowerCase()));
      })
      .map((skill) => skill.id);

    setSelectedSkillIds(idsEncontrados);
    setExtractNotice(
      idsEncontrados.length > 0
        ? `${idsEncontrados.length} ${
            idsEncontrados.length === 1 ? "skill identificada" : "skills identificadas"
          } no texto da vaga.`
        : "Nenhuma skill do dicionário foi encontrada nesse texto."
    );
  };

  if (!secret) {
    return (
      <div className="py-24 px-4 text-center space-y-3">
        <AlertCircle className="w-12 h-12 mx-auto text-red-400" aria-hidden="true" />
        <h1 className="text-2xl font-bold text-red-400">Acesso Negado</h1>
        <p className="text-sm text-vscode-comment">Chave de acesso inválida ou não informada.</p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto py-4 sm:py-6 space-y-6 animate-fade-up">
      <header className="border-b border-vscode-border pb-5">
        <p className="text-xs font-mono text-vscode-comment">{"// admin/cv/match"}</p>
        <h1 className="text-3xl font-bold tracking-tight text-vscode-text mt-1">Match de Vagas</h1>
        <p className="text-sm text-vscode-comment mt-1">
          Selecione ou extraia os requisitos da vaga para encontrar o currículo mais compatível.
        </p>
      </header>

      <div aria-live="polite">
        {error && (
          <div
            role="alert"
            className="px-4 py-3 rounded-md border bg-red-500/10 border-red-500/40 text-red-400 text-sm flex items-center gap-2.5 animate-banner-in"
          >
            <AlertCircle size={16} className="shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <section className="bg-vscode-sidebar/80 p-5 sm:p-6 rounded-lg border border-vscode-border space-y-4">
        <label
          htmlFor="job-description-input"
          className="block text-xs font-semibold uppercase tracking-wider text-vscode-comment"
        >
          Extrator de Skills da Vaga
        </label>
        <textarea
          id="job-description-input"
          value={textoVaga}
          onChange={(e) => setTextoVaga(e.target.value)}
          placeholder="Cole aqui a descrição da vaga para extrair as skills automaticamente..."
          className="w-full h-32 bg-vscode-bg border border-vscode-border rounded-md p-3 text-sm text-vscode-text placeholder:text-vscode-comment/70 focus-ring transition-colors resize-y"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={extrairSkills}
            disabled={!textoVaga.trim()}
            className="bg-vscode-highlight hover:bg-vscode-accentHover text-vscode-bg px-4 py-2 rounded-md transition-colors text-sm font-semibold disabled:opacity-50 focus-ring"
          >
            Extrair Skills
          </button>
          {extractNotice && (
            <span role="status" className="text-xs text-vscode-comment animate-banner-in">
              {extractNotice}
            </span>
          )}
        </div>
      </section>

      <section className="bg-vscode-sidebar/80 p-5 sm:p-6 rounded-lg border border-vscode-border space-y-4">
        <div className="flex justify-between items-center gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-vscode-comment">
            Tecnologias Selecionadas ({selectedSkillIds.length})
          </h2>
          {selectedSkillIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedSkillIds([]);
                setExtractNotice(null);
              }}
              className="text-xs font-medium text-red-400 hover:text-red-300 transition-colors focus-ring rounded px-2 py-1"
            >
              Limpar seleção
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {allSkills.map((skill) => {
            const isSelected = selectedSkillIds.includes(skill.id);
            return (
              <button
                key={skill.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() =>
                  setSelectedSkillIds((prev) =>
                    isSelected ? prev.filter((id) => id !== skill.id) : [...prev, skill.id]
                  )
                }
                className={`px-3 py-1.5 rounded-md text-xs sm:text-sm border transition-colors duration-150 focus-ring ${
                  isSelected
                    ? "bg-vscode-highlight text-vscode-bg border-vscode-highlight font-semibold"
                    : "bg-vscode-bg border-vscode-border text-vscode-comment hover:text-vscode-text hover:border-vscode-highlight/50"
                }`}
              >
                {skill.name}
              </button>
            );
          })}
        </div>
      </section>

      {hasSearched && (
        <section aria-live="polite" className="space-y-5 animate-fade-up">
          <h2 className="text-lg font-semibold flex items-center gap-2 text-vscode-text">
            <Trophy size={18} className="text-vscode-highlight" aria-hidden="true" />
            <span>Resultados (Top 5)</span>
          </h2>

          {isLoading ? (
            <div className="flex items-center justify-center gap-2.5 py-12 border border-vscode-border rounded-lg bg-vscode-sidebar/40 text-sm text-vscode-comment">
              <Loader2 className="animate-spin w-5 h-5 text-vscode-highlight" aria-hidden="true" />
              <span>Buscando currículos compatíveis...</span>
            </div>
          ) : results.length === 0 ? (
            <p className="text-center py-12 px-4 text-sm text-vscode-comment border border-dashed border-vscode-border rounded-lg bg-vscode-sidebar/40">
              Nenhum currículo atende aos requisitos selecionados.
            </p>
          ) : (
            <div className="grid gap-4">
              {results.map((cv, index) => (
                <div
                  key={cv.id}
                  className={`relative p-5 rounded-lg border flex flex-col md:flex-row md:items-center justify-between gap-5 transition-colors duration-150 ${
                    index === 0
                      ? "bg-vscode-highlight/10 border-vscode-highlight/60"
                      : "bg-vscode-sidebar/80 border-vscode-border hover:border-vscode-highlight/40"
                  }`}
                >
                  <div className="space-y-3 flex-1 min-w-0">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-lg font-semibold text-vscode-text truncate">
                          {cv.title}
                        </h3>
                        {index === 0 && (
                          <span className="bg-vscode-highlight text-vscode-bg text-xs font-semibold px-2.5 py-0.5 rounded-md">
                            Melhor Match
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono text-vscode-comment truncate">
                        {cv.file_name}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {cv.matched_skills.map((skill) => (
                        <span
                          key={skill}
                          className="inline-flex items-center gap-1 text-xs text-vscode-success bg-vscode-success/10 px-2 py-0.5 rounded-md border border-vscode-success/30"
                        >
                          <CheckCircle2 size={12} aria-hidden="true" />
                          <span>{skill}</span>
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-5 shrink-0">
                    <div className="text-left md:text-right">
                      <div className="text-2xl font-bold font-mono tabular-nums text-vscode-highlight">
                        {cv.match_count}
                        <span className="text-sm font-normal text-vscode-comment">
                          /{selectedSkillIds.length}
                        </span>
                      </div>
                      <div className="text-xs text-vscode-comment">Skills compatíveis</div>
                    </div>

                    <a
                      href={`/api/cv/${cv.id}/download?secret=${encodeURIComponent(secret)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center w-11 h-11 bg-vscode-bg hover:bg-vscode-highlight hover:text-vscode-bg rounded-md transition-colors duration-150 border border-vscode-border focus-ring"
                      title="Visualizar currículo em PDF"
                      aria-label={`Visualizar PDF de ${cv.title}`}
                    >
                      <Eye size={20} aria-hidden="true" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default function CVMatch() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-vscode-comment">Carregando...</div>}>
      <CVMatchContent />
    </Suspense>
  );
}
