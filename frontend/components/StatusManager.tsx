"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, AlertCircle, Loader2 } from "lucide-react";

interface Props {
  initialStatus: string;
  initialCompany: string;
  initialBio: string;
  initialRole: string;
  initialProjects: string;
}

type FeedbackState = {
  type: "success" | "error";
  message: string;
} | null;

export default function StatusManager({
  initialStatus,
  initialCompany,
  initialBio,
  initialRole,
  initialProjects,
}: Props) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [company, setCompany] = useState(initialCompany);
  const [bio, setBio] = useState(initialBio);
  const [role, setRole] = useState(initialRole);
  const [projects, setProjects] = useState(initialProjects);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  const save = async (key: string, value: string, label: string) => {
    setSavingKey(key);
    setFeedback(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value }),
      });

      if (res.status === 401) {
        router.replace("/admin/login?next=/admin/tracking");
        return;
      }

      if (!res.ok) {
        let errorMsg = `Não foi possível salvar "${label}".`;
        try {
          const data = await res.json();
          if (data?.error) errorMsg = `${errorMsg} (${data.error})`;
        } catch {
          // Ignore non-JSON error body
        }
        setFeedback({ type: "error", message: errorMsg });
        return;
      }

      if (key === "hire_status") setStatus(value);
      if (key === "company_name") setCompany(value);
      if (key === "bio") setBio(value);
      if (key === "role") setRole(value);
      if (key === "featured_projects") setProjects(value);

      setFeedback({ type: "success", message: `${label} salvo com sucesso.` });
    } catch {
      setFeedback({
        type: "error",
        message: `Erro de conexão ao salvar "${label}". Tente novamente.`,
      });
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="surface-card space-y-5 p-5 sm:p-6 rounded-lg">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="space-y-1.5">
          <label
            htmlFor="setting-hire-status"
            className="block text-xs font-semibold text-vscode-comment uppercase tracking-wider"
          >
            Status Profissional
          </label>
          <select
            id="setting-hire-status"
            value={status}
            onChange={(e) => save("hire_status", e.target.value, "Status profissional")}
            className="w-full bg-vscode-bg border border-vscode-border px-3 py-2.5 rounded-md text-sm text-vscode-text focus-ring transition-colors"
          >
            <option value="available">Disponível para contratação</option>
            <option value="open">Aberto a oportunidades</option>
            <option value="busy">Trabalhando / Ocupado</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="setting-company-name"
            className="block text-xs font-semibold text-vscode-comment uppercase tracking-wider"
          >
            Empresa
          </label>
          <input
            id="setting-company-name"
            type="text"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            onBlur={() => save("company_name", company, "Empresa")}
            placeholder="Ex.: Empresa, Freelance, Startup..."
            className="w-full bg-vscode-bg border border-vscode-border px-3 py-2.5 rounded-md text-sm text-vscode-text placeholder:text-vscode-comment/70 focus-ring transition-colors"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="setting-job-role"
          className="block text-xs font-semibold text-vscode-comment uppercase tracking-wider"
        >
          Cargo / Subtítulo
        </label>
        <input
          id="setting-job-role"
          type="text"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          onBlur={() => save("role", role, "Cargo / Subtítulo")}
          placeholder="Ex.: Back-end Developer | Data Engineering & AI"
          className="w-full bg-vscode-bg border border-vscode-border px-3 py-2.5 rounded-md text-sm text-vscode-text placeholder:text-vscode-comment/70 focus-ring transition-colors"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="setting-featured-projects"
          className="block text-xs font-semibold text-vscode-comment uppercase tracking-wider"
        >
          Projetos em Destaque (CSV, máx. 8)
        </label>
        <input
          id="setting-featured-projects"
          type="text"
          value={projects}
          onChange={(e) => setProjects(e.target.value)}
          onBlur={() => save("featured_projects", projects, "Projetos em destaque")}
          placeholder="usuario/repo, usuario/repo2..."
          className="w-full bg-vscode-bg border border-vscode-border px-3 py-2.5 rounded-md text-sm text-vscode-text placeholder:text-vscode-comment/70 font-mono focus-ring transition-colors"
        />
        <p className="text-xs text-vscode-comment font-mono">
          Ex.: Victor-Vaglieri/NFSe-Plat, Victor-Vaglieri/LiveFolio
        </p>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="setting-bio"
          className="block text-xs font-semibold text-vscode-comment uppercase tracking-wider"
        >
          Biografia do Perfil
        </label>
        <textarea
          id="setting-bio"
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          onBlur={() => save("bio", bio, "Biografia do perfil")}
          placeholder="Descreva seu foco técnico e experiência..."
          rows={4}
          className="w-full bg-vscode-bg border border-vscode-border px-3 py-2.5 rounded-md text-sm text-vscode-text placeholder:text-vscode-comment/70 focus-ring transition-colors resize-y"
        />
      </div>

      <div aria-live="polite" className="min-h-[28px] flex items-center justify-between gap-3">
        {savingKey ? (
          <div className="inline-flex items-center gap-2 text-xs text-vscode-highlight animate-banner-in">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            <span>Salvando alterações...</span>
          </div>
        ) : feedback ? (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className={`w-full px-3 py-2 rounded-md border text-xs flex items-center gap-2 animate-banner-in ${
              feedback.type === "success"
                ? "bg-vscode-success/10 border-vscode-success/30 text-vscode-success"
                : "bg-red-500/10 border-red-500/40 text-red-400"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 size={14} className="shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
        ) : (
          <p className="text-xs text-vscode-comment">
            As alterações são salvas automaticamente ao mudar a seleção ou sair do campo.
          </p>
        )}
      </div>
    </div>
  );
}
