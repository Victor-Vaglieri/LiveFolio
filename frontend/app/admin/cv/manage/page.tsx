"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Trash2, Eye, AlertCircle, CheckCircle2, Loader2, Tag } from "lucide-react";

interface CV {
  id: string;
  title: string;
  file_name: string;
  created_at: string;
  skills: string[];
}

interface Skill {
  id: string;
  name: string;
}

type Feedback = {
  type: "success" | "error";
  message: string;
} | null;

function CVManageContent() {
  const searchParams = useSearchParams();
  const secret = searchParams.get("secret");

  const [cvs, setCvs] = useState<CV[]>([]);
  const [allSkills, setAllSkills] = useState<Skill[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [isSavingTags, setIsSavingTags] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const loadData = useCallback(async () => {
    if (!secret) return;
    setIsLoading(true);
    try {
      const encodedSecret = encodeURIComponent(secret);
      const [cvsRes, skillsRes] = await Promise.all([
        fetch(`/api/cv?secret=${encodedSecret}`),
        fetch(`/api/skills?secret=${encodedSecret}`),
      ]);

      if (!cvsRes.ok || !skillsRes.ok) {
        setFeedback({
          type: "error",
          message: "Não foi possível carregar os currículos e skills. Verifique a conexão.",
        });
        return;
      }

      const cvsData = await cvsRes.json();
      const skillsData = await skillsRes.json();

      if (Array.isArray(cvsData)) setCvs(cvsData);
      if (Array.isArray(skillsData)) setAllSkills(skillsData);
    } catch {
      setFeedback({
        type: "error",
        message: "Erro de rede ao carregar a base de currículos.",
      });
    } finally {
      setIsLoading(false);
    }
  }, [secret]);

  useEffect(() => {
    if (!secret) return;
    loadData();
  }, [secret, loadData]);

  const handleDelete = async (id: string) => {
    if (!secret) return;
    setDeletingId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/cv/${id}?secret=${encodeURIComponent(secret)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setFeedback({ type: "error", message: "Não foi possível excluir o currículo." });
        return;
      }
      setCvs((prev) => prev.filter((cv) => cv.id !== id));
      setConfirmDeleteId(null);
      setFeedback({ type: "success", message: "Currículo excluído com sucesso." });
    } catch {
      setFeedback({ type: "error", message: "Erro de rede ao excluir o currículo." });
    } finally {
      setDeletingId(null);
    }
  };

  const startEditTags = (cv: CV) => {
    setConfirmDeleteId(null);
    setEditingId(cv.id);
    const skillIds = allSkills.filter((s) => cv.skills.includes(s.name)).map((s) => s.id);
    setSelectedSkills(skillIds);
  };

  const saveTags = async (cvId: string) => {
    setIsSavingTags(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/cv/${cvId}/tags`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skillIds: selectedSkills, secret }),
      });
      if (!res.ok) {
        setFeedback({ type: "error", message: "Não foi possível salvar as tags." });
        return;
      }
      setEditingId(null);
      await loadData();
      setFeedback({ type: "success", message: "Tags atualizadas com sucesso." });
    } catch {
      setFeedback({ type: "error", message: "Erro de rede ao salvar as tags." });
    } finally {
      setIsSavingTags(false);
    }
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
        <p className="text-xs font-mono text-vscode-comment">{"// admin/cv/manage"}</p>
        <h1 className="text-3xl font-bold tracking-tight text-vscode-text mt-1">
          Gerenciar Currículos
        </h1>
        <p className="text-sm text-vscode-comment mt-1">
          Visualize, edite tags ou remova currículos cadastrados na base.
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

      {isLoading ? (
        <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-vscode-comment">
          <Loader2 className="animate-spin w-5 h-5 text-vscode-highlight" aria-hidden="true" />
          <span>Carregando base de currículos...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {cvs.length === 0 && (
            <div className="text-center text-vscode-comment py-12 px-4 col-span-full border border-dashed border-vscode-border rounded-lg bg-vscode-sidebar/40 text-sm">
              Nenhum currículo encontrado.
            </div>
          )}

          {cvs.map((cv) => (
            <div
              key={cv.id}
              className="border border-vscode-border rounded-lg bg-vscode-sidebar/80 overflow-hidden"
            >
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <h2 className="font-semibold text-base text-vscode-text truncate">{cv.title}</h2>
                  <p className="text-xs font-mono tabular-nums text-vscode-comment truncate">
                    {cv.file_name} • {new Date(cv.created_at).toLocaleDateString("pt-BR")}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={`/api/cv/${cv.id}/download?secret=${encodeURIComponent(secret)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center w-9 h-9 hover:bg-vscode-highlight/15 rounded-md transition-colors text-vscode-comment hover:text-vscode-highlight focus-ring"
                    title="Visualizar PDF"
                    aria-label={`Visualizar PDF de ${cv.title}`}
                  >
                    <Eye size={18} aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => startEditTags(cv)}
                    className={`inline-flex items-center justify-center w-9 h-9 hover:bg-vscode-highlight/15 rounded-md transition-colors focus-ring ${
                      editingId === cv.id
                        ? "text-vscode-highlight bg-vscode-highlight/10"
                        : "text-vscode-comment hover:text-vscode-highlight"
                    }`}
                    title="Editar tags"
                    aria-label={`Editar tags de ${cv.title}`}
                    aria-pressed={editingId === cv.id}
                  >
                    <Tag size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDeleteId((prev) => (prev === cv.id ? null : cv.id))
                    }
                    className="inline-flex items-center justify-center w-9 h-9 hover:bg-red-500/15 rounded-md transition-colors text-vscode-comment hover:text-red-400 focus-ring"
                    title="Excluir currículo"
                    aria-label={`Excluir currículo ${cv.title}`}
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {confirmDeleteId === cv.id && (
                <div className="px-4 py-3 bg-red-500/10 border-t border-red-500/30 flex flex-wrap items-center justify-between gap-3 animate-banner-in">
                  <span className="text-xs text-red-300 font-medium">
                    Confirmar exclusão definitiva deste currículo?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDelete(cv.id)}
                      disabled={deletingId === cv.id}
                      className="px-3 py-1 rounded-md text-xs font-semibold bg-red-500 text-vscode-bg hover:bg-red-400 disabled:opacity-50 transition-colors focus-ring"
                    >
                      {deletingId === cv.id ? "Excluindo..." : "Confirmar"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-3 py-1 rounded-md text-xs border border-vscode-border text-vscode-text hover:bg-vscode-hover transition-colors focus-ring"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {/* Seção de Tags */}
              <div className="px-4 pb-4 border-t border-vscode-border pt-3">
                {editingId === cv.id ? (
                  <div className="space-y-4 animate-fade-up">
                    <div className="flex flex-wrap gap-2">
                      {allSkills.map((skill) => {
                        const isSelected = selectedSkills.includes(skill.id);
                        return (
                          <button
                            key={skill.id}
                            type="button"
                            onClick={() =>
                              setSelectedSkills((prev) =>
                                isSelected
                                  ? prev.filter((id) => id !== skill.id)
                                  : [...prev, skill.id]
                              )
                            }
                            aria-pressed={isSelected}
                            className={`px-2.5 py-1 rounded-md text-xs border transition-colors focus-ring ${
                              isSelected
                                ? "bg-vscode-highlight/20 border-vscode-highlight text-vscode-highlight font-medium"
                                : "border-vscode-border text-vscode-comment hover:text-vscode-text"
                            }`}
                          >
                            {skill.name}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => saveTags(cv.id)}
                        disabled={isSavingTags}
                        className="bg-vscode-highlight hover:bg-vscode-accentHover text-vscode-bg text-xs font-semibold px-4 py-1.5 rounded-md inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors focus-ring"
                      >
                        {isSavingTags ? (
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <Tag size={14} aria-hidden="true" />
                        )}
                        <span>{isSavingTags ? "Salvando..." : "Salvar Tags"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="text-xs border border-vscode-border px-4 py-1.5 rounded-md text-vscode-text hover:bg-vscode-hover transition-colors focus-ring"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {cv.skills.length > 0 ? (
                      cv.skills.map((skill) => (
                        <span
                          key={skill}
                          className="px-2 py-0.5 bg-vscode-bg rounded-md text-xs text-vscode-text border border-vscode-border"
                        >
                          {skill}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-vscode-comment italic">
                        Sem tags identificadas
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CVManage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-vscode-comment">Carregando...</div>}>
      <CVManageContent />
    </Suspense>
  );
}
