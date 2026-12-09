"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, AlertCircle, CheckCircle2, Loader2, BookOpen, Pencil } from "lucide-react";

interface Skill {
  id: string;
  name: string;
  search_terms: string[];
  color?: string;
}

type Feedback = {
  type: "success" | "error";
  message: string;
} | null;

// Curated dark-mode accessible accent palette (contrast >= 4.5:1 on #121314 / #181A1C)
const SKILL_PALETTE = [
  "#3994BC",
  "#73C991",
  "#79C0FF",
  "#D2A8FF",
  "#FFA657",
  "#FF7B72",
  "#56D4DD",
  "#E3B341",
];

function SkillsDictionaryContent() {
  const searchParams = useSearchParams();
  const secret = searchParams.get("secret");

  const [skills, setSkills] = useState<Skill[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [newName, setNewName] = useState("");
  const [newTerms, setNewTerms] = useState("");
  const [newColor, setNewColor] = useState(SKILL_PALETTE[0]);
  const [isAdding, setIsAdding] = useState(false);
  const [editingSkill, setEditingSkill] = useState<Skill | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const pickNextColor = (count: number) => SKILL_PALETTE[count % SKILL_PALETTE.length];

  const loadSkills = useCallback(async () => {
    if (!secret) return;
    setIsLoading(true);
    try {
      const res = await fetch(`/api/skills?secret=${encodeURIComponent(secret)}`);
      if (!res.ok) {
        setFeedback({
          type: "error",
          message: "Não foi possível carregar o dicionário de skills.",
        });
        return;
      }
      const data = await res.json();
      if (Array.isArray(data)) {
        setSkills(data);
        setNewColor(pickNextColor(data.length));
      }
    } catch {
      setFeedback({
        type: "error",
        message: "Erro de rede ao carregar as skills cadastradas.",
      });
    } finally {
      setIsLoading(false);
    }
  }, [secret]);

  useEffect(() => {
    if (!secret) return;
    loadSkills();
  }, [secret, loadSkills]);

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newTerms.trim() || !secret) {
      setFeedback({
        type: "error",
        message: "Preencha o nome da skill e ao menos um termo de busca.",
      });
      return;
    }

    setIsAdding(true);
    setFeedback(null);
    const termsArray = newTerms
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t !== "");

    try {
      if (editingSkill) {
        const res = await fetch("/api/skills", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editingSkill.id,
            name: newName.trim(),
            search_terms: termsArray,
            color: newColor,
            secret,
          }),
        });
        if (!res.ok) {
          setFeedback({ type: "error", message: "Não foi possível atualizar a skill." });
          return;
        }
        setEditingSkill(null);
        setNewName("");
        setNewTerms("");
        await loadSkills();
        setFeedback({ type: "success", message: "Skill atualizada com sucesso." });
      } else {
        const res = await fetch("/api/skills", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: newName.trim(),
            search_terms: termsArray,
            color: newColor,
            secret,
          }),
        });
        if (!res.ok) {
          setFeedback({ type: "error", message: "Não foi possível adicionar a skill." });
          return;
        }
        setNewName("");
        setNewTerms("");
        await loadSkills();
        setFeedback({ type: "success", message: "Skill adicionada ao dicionário." });
      }
    } catch {
      setFeedback({ type: "error", message: "Erro de conexão ao salvar a skill." });
    } finally {
      setIsAdding(false);
    }
  };

  const startEdit = (skill: Skill) => {
    setEditingSkill(skill);
    setNewName(skill.name);
    setNewTerms(Array.isArray(skill.search_terms) ? skill.search_terms.join(", ") : "");
    setNewColor(skill.color || SKILL_PALETTE[0]);
    setFeedback(null);
    document.getElementById("main-content")?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEdit = () => {
    setEditingSkill(null);
    setNewName("");
    setNewTerms("");
    setNewColor(pickNextColor(skills.length));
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
    <div className="max-w-6xl mx-auto py-4 sm:py-6 space-y-8 animate-fade-up">
      <header className="border-b border-vscode-border pb-5">
        <p className="text-xs font-mono text-vscode-comment">{"// admin/cv/skills"}</p>
        <h1 className="text-3xl font-bold tracking-tight text-vscode-text mt-1">
          Dicionário de Tecnologias
        </h1>
        <p className="text-sm text-vscode-comment mt-1">
          Gerencie os termos buscados automaticamente durante o parsing dos currículos em PDF.
        </p>
      </header>

      <div aria-live="polite">
        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className={`px-4 py-3 rounded-md border text-sm flex items-center gap-2.5 animate-banner-in ${
              feedback.type === "success"
                ? "bg-vscode-success/10 border-vscode-success/30 text-vscode-success"
                : "bg-red-500/10 border-red-500/40 text-red-400"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle size={16} className="shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}
      </div>

      {/* Formulário de Adição/Edição */}
      <section className="bg-vscode-sidebar/80 p-5 sm:p-6 rounded-lg border border-vscode-border">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-vscode-comment mb-4">
          {editingSkill ? `Editando: ${editingSkill.name}` : "Adicionar Nova Skill"}
        </h2>
        <form onSubmit={handleAddSkill} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="skill-name-input"
                className="block text-xs font-semibold uppercase tracking-wider text-vscode-comment"
              >
                Nome da Skill
              </label>
              <input
                id="skill-name-input"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex.: Spring Boot"
                className="w-full bg-vscode-bg border border-vscode-border px-3 py-2 rounded-md text-sm text-vscode-text placeholder:text-vscode-comment/70 focus-ring"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="skill-terms-input"
                className="block text-xs font-semibold uppercase tracking-wider text-vscode-comment"
              >
                Termos de Busca (separados por vírgula)
              </label>
              <input
                id="skill-terms-input"
                type="text"
                value={newTerms}
                onChange={(e) => setNewTerms(e.target.value)}
                placeholder="Ex.: spring, spring boot, springboot"
                className="w-full bg-vscode-bg border border-vscode-border px-3 py-2 rounded-md text-sm text-vscode-text placeholder:text-vscode-comment/70 focus-ring"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="skill-color-text"
                className="block text-xs font-semibold uppercase tracking-wider text-vscode-comment"
              >
                Cor da Skill
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="skill-color-picker"
                  type="color"
                  aria-label="Selecionar cor da skill"
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  className="h-9 w-11 bg-vscode-bg border border-vscode-border rounded-md cursor-pointer focus-ring shrink-0"
                />
                <input
                  id="skill-color-text"
                  type="text"
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  className="flex-1 bg-vscode-bg border border-vscode-border px-3 py-2 rounded-md text-sm font-mono uppercase text-vscode-text focus-ring"
                  placeholder="#3994BC"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Paleta sugerida">
                {SKILL_PALETTE.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setNewColor(swatch)}
                    aria-label={`Usar cor ${swatch}`}
                    aria-pressed={newColor.toUpperCase() === swatch.toUpperCase()}
                    className={`w-6 h-6 rounded-md border transition-transform focus-ring ${
                      newColor.toUpperCase() === swatch.toUpperCase()
                        ? "border-vscode-text scale-110"
                        : "border-vscode-border"
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="submit"
              disabled={isAdding}
              className="bg-vscode-highlight hover:bg-vscode-accentHover text-vscode-bg font-semibold px-5 py-2 rounded-md text-sm inline-flex items-center gap-2 disabled:opacity-50 transition-colors focus-ring"
            >
              {isAdding ? (
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <Plus size={16} aria-hidden="true" />
              )}
              <span>{editingSkill ? "Salvar Alterações" : "Adicionar ao Dicionário"}</span>
            </button>
            {editingSkill && (
              <button
                type="button"
                onClick={cancelEdit}
                className="bg-vscode-bg border border-vscode-border text-vscode-text px-5 py-2 rounded-md text-sm hover:bg-vscode-hover transition-colors focus-ring"
              >
                Cancelar
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Lista de Skills */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold flex items-center gap-2 text-vscode-text">
          <BookOpen className="text-vscode-highlight" size={18} aria-hidden="true" />
          <span>Skills Cadastradas ({skills.length})</span>
        </h2>

        {isLoading ? (
          <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-vscode-comment">
            <Loader2 className="animate-spin w-5 h-5 text-vscode-highlight" aria-hidden="true" />
            <span>Carregando skills...</span>
          </div>
        ) : skills.length === 0 ? (
          <div className="py-12 px-4 text-center border border-dashed border-vscode-border rounded-lg bg-vscode-sidebar/40 text-sm text-vscode-comment">
            Nenhuma skill cadastrada ainda.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {skills.map((skill) => (
              <div
                key={skill.id}
                className="p-4 border border-vscode-border rounded-lg bg-vscode-sidebar/80 flex flex-col justify-between gap-4 hover:border-vscode-highlight/50 transition-colors duration-150"
                style={{ borderLeftWidth: "3px", borderLeftColor: skill.color || SKILL_PALETTE[0] }}
              >
                <div>
                  <div className="flex justify-between items-center gap-2">
                    <h3 className="font-semibold text-sm text-vscode-text truncate" title={skill.name}>
                      {skill.name}
                    </h3>
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: skill.color || SKILL_PALETTE[0] }}
                      aria-hidden="true"
                    />
                  </div>
                  <p
                    className="text-xs font-mono text-vscode-comment line-clamp-2 mt-1.5"
                    title={Array.isArray(skill.search_terms) ? skill.search_terms.join(", ") : ""}
                  >
                    {Array.isArray(skill.search_terms) ? skill.search_terms.join(", ") : ""}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => startEdit(skill)}
                  className="inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-vscode-bg border border-vscode-border px-3 py-1.5 rounded-md text-vscode-text hover:text-vscode-highlight hover:border-vscode-highlight/50 transition-colors focus-ring"
                >
                  <Pencil size={12} aria-hidden="true" />
                  <span>Editar</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function SkillsDictionary() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-vscode-comment">Carregando...</div>}>
      <SkillsDictionaryContent />
    </Suspense>
  );
}
