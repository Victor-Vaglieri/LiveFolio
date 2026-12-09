"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Upload, Check, AlertCircle, CheckCircle2, Plus, X, Loader2 } from "lucide-react";

type Feedback = {
  type: "success" | "error";
  message: string;
} | null;

function CVUploadContent() {
  const searchParams = useSearchParams();
  const secret = searchParams.get("secret");

  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<{
    cvId: string;
    detectedSkills: string[];
  } | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const [allSkills, setAllSkills] = useState<{ id: string; name: string }[]>([]);
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    if (!secret) return;
    fetch(`/api/skills?secret=${encodeURIComponent(secret)}`)
      .then((res) => {
        if (!res.ok) throw new Error("Falha ao carregar dicionário.");
        return res.json();
      })
      .then((data) => {
        if (Array.isArray(data)) setAllSkills(data);
      })
      .catch(() => {
        setFeedback({
          type: "error",
          message: "Não foi possível carregar o dicionário de skills.",
        });
      });
  }, [secret]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !secret) {
      setFeedback({ type: "error", message: "Selecione um arquivo PDF antes de enviar." });
      return;
    }

    setIsUploading(true);
    setFeedback(null);
    setUploadResult(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("title", title);
    formData.append("secret", secret);

    try {
      const res = await fetch("/api/cv/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setUploadResult(data);
        const detectedIds = allSkills
          .filter((s) => Array.isArray(data.detectedSkills) && data.detectedSkills.includes(s.name))
          .map((s) => s.id);
        setSelectedSkills(detectedIds);
      } else {
        setFeedback({ type: "error", message: data.error || "Falha ao processar o upload." });
      }
    } catch {
      setFeedback({ type: "error", message: "Erro de conexão ao enviar o arquivo." });
    } finally {
      setIsUploading(false);
    }
  };

  const syncTags = async () => {
    if (!uploadResult || !secret) return;
    setIsSyncing(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/cv/${uploadResult.cvId}/tags`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skillIds: selectedSkills, secret }),
      });
      if (!res.ok) {
        setFeedback({ type: "error", message: "Não foi possível sincronizar as tags." });
        return;
      }
      setFeedback({ type: "success", message: "Tags sincronizadas com sucesso." });
    } catch {
      setFeedback({ type: "error", message: "Erro de conexão ao sincronizar as tags." });
    } finally {
      setIsSyncing(false);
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
    <div className="max-w-4xl mx-auto py-4 sm:py-6 space-y-6 animate-fade-up">
      <header className="border-b border-vscode-border pb-5">
        <p className="text-xs font-mono text-vscode-comment">{"// admin/cv/upload"}</p>
        <h1 className="text-3xl font-bold tracking-tight text-vscode-text mt-1">
          Upload de Currículo
        </h1>
        <p className="text-sm text-vscode-comment mt-1">
          Envie uma nova variação do seu currículo em PDF para extração automática de skills.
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

      {!uploadResult ? (
        <form
          onSubmit={handleUpload}
          className="space-y-6 bg-vscode-sidebar/80 p-5 sm:p-6 rounded-lg border border-vscode-border"
        >
          <div className="space-y-1.5">
            <label htmlFor="cv-title-input" className="block text-sm font-medium text-vscode-text">
              Título / Foco do CV
            </label>
            <input
              id="cv-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Back-end Java / Engenharia de Dados"
              className="w-full bg-vscode-bg border border-vscode-border px-3 py-2.5 rounded-md text-sm text-vscode-text placeholder:text-vscode-comment/70 focus-ring"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cv-file-input" className="block text-sm font-medium text-vscode-text">
              Arquivo PDF
            </label>
            <div className="border-2 border-dashed border-vscode-border rounded-lg p-8 text-center hover:border-vscode-highlight/70 focus-within:border-vscode-highlight focus-within:ring-2 focus-within:ring-vscode-highlight/40 transition-colors cursor-pointer relative bg-vscode-bg/60">
              <input
                id="cv-file-input"
                type="file"
                accept=".pdf"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
              <Upload className="w-10 h-10 mx-auto text-vscode-comment mb-2" aria-hidden="true" />
              <p className="text-sm text-vscode-text font-medium">
                {file ? file.name : "Clique ou arraste o PDF aqui"}
              </p>
              <p className="text-xs text-vscode-comment mt-1">Formato aceito: .pdf</p>
            </div>
          </div>

          <button
            type="submit"
            disabled={isUploading}
            className="w-full bg-vscode-highlight hover:bg-vscode-accentHover text-vscode-bg font-semibold py-2.5 px-4 rounded-md disabled:opacity-50 flex justify-center items-center gap-2 text-sm transition-colors focus-ring"
          >
            {isUploading ? (
              <Loader2 size={18} className="animate-spin" aria-hidden="true" />
            ) : (
              <Upload size={18} aria-hidden="true" />
            )}
            <span>{isUploading ? "Processando..." : "Fazer Upload e Analisar"}</span>
          </button>
        </form>
      ) : (
        <div className="space-y-6 animate-fade-up">
          <div className="bg-vscode-success/10 border border-vscode-success/40 p-5 rounded-lg flex items-center gap-4">
            <div className="bg-vscode-success rounded-full p-2 text-vscode-bg shrink-0">
              <Check size={20} aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-vscode-text">Upload concluído!</h2>
              <p className="text-sm text-vscode-comment">
                O sistema analisou o currículo e selecionou as tags identificadas abaixo.
              </p>
            </div>
          </div>

          <div className="space-y-3 bg-vscode-sidebar/80 p-5 rounded-lg border border-vscode-border">
            <h3 className="text-sm font-semibold text-vscode-text">Revisar Tags</h3>
            <div className="flex flex-wrap gap-2">
              {allSkills.map((skill) => {
                const isSelected = selectedSkills.includes(skill.id);
                return (
                  <button
                    key={skill.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      setSelectedSkills((prev) =>
                        isSelected ? prev.filter((id) => id !== skill.id) : [...prev, skill.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-md text-xs sm:text-sm border transition-colors inline-flex items-center gap-1.5 focus-ring ${
                      isSelected
                        ? "bg-vscode-highlight/20 border-vscode-highlight text-vscode-highlight font-medium"
                        : "bg-vscode-bg border-vscode-border text-vscode-comment hover:text-vscode-text hover:border-vscode-highlight/50"
                    }`}
                  >
                    <span>{skill.name}</span>
                    {isSelected ? (
                      <X size={13} aria-hidden="true" />
                    ) : (
                      <Plus size={13} aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={syncTags}
              disabled={isSyncing}
              className="flex-1 bg-vscode-highlight hover:bg-vscode-accentHover text-vscode-bg font-semibold py-2.5 px-4 rounded-md flex justify-center items-center gap-2 text-sm disabled:opacity-50 transition-colors focus-ring"
            >
              {isSyncing ? (
                <Loader2 size={18} className="animate-spin" aria-hidden="true" />
              ) : (
                <Check size={18} aria-hidden="true" />
              )}
              <span>{isSyncing ? "Salvando..." : "Salvar Alterações"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUploadResult(null);
                setFile(null);
                setTitle("");
                setSelectedSkills([]);
                setFeedback(null);
              }}
              className="px-5 py-2.5 border border-vscode-border rounded-md text-sm text-vscode-text hover:bg-vscode-hover transition-colors focus-ring"
            >
              Fazer Novo Upload
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CVUpload() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-vscode-comment">Carregando...</div>}>
      <CVUploadContent />
    </Suspense>
  );
}
