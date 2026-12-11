"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock, AlertCircle, Loader2, ArrowRight } from "lucide-react";

function sanitizeClientNextPath(nextPath: string | null): string {
  if (!nextPath || /[\x00-\x1f\x7f\\]/.test(nextPath)) {
    return "/admin/tracking";
  }

  const trimmed = nextPath.trim();
  if (
    !trimmed ||
    trimmed.startsWith("//") ||
    !trimmed.startsWith("/admin") ||
    trimmed.includes("..")
  ) {
    return "/admin/tracking";
  }

  if (trimmed.length > 6 && trimmed[6] !== "/" && trimmed[6] !== "?") {
    return "/admin/tracking";
  }

  return trimmed;
}

function AdminLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeClientNextPath(searchParams.get("next"));

  const [secretInput, setSecretInput] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secretInput) {
      setError("Informe a chave de acesso administrativo.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: secretInput }),
      });

      if (res.status === 401) {
        setError("Chave de acesso inválida.");
        return;
      }

      if (!res.ok) {
        setError("Não foi possível iniciar a sessão administrativa.");
        return;
      }

      router.replace(nextPath);
      router.refresh();
    } catch {
      setError("Erro de conexão ao autenticar. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      lang="pt-BR"
      className="min-h-[70vh] flex items-center justify-center py-12 px-4 animate-fade-up"
    >
      <div className="surface-card w-full max-w-md p-6 sm:p-8 rounded-lg space-y-6">
        <header className="space-y-2 border-b border-vscode-border pb-5">
          <p className="text-xs font-mono text-vscode-comment">
            {"// admin/login"}
          </p>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-md bg-vscode-bg border border-vscode-border">
              <Lock
                size={18}
                className="text-vscode-highlight"
                aria-hidden="true"
              />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-vscode-heading">
              Acesso Administrativo
            </h1>
          </div>
          <p className="text-sm text-vscode-comment">
            Autentique-se para gerenciar métricas, currículos ATS e
            sincronizações.
          </p>
        </header>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-1.5">
            <label
              htmlFor="admin-secret-input"
              className="block text-xs font-semibold uppercase tracking-wider text-vscode-comment"
            >
              Chave Administrativa
            </label>
            <input
              id="admin-secret-input"
              type="password"
              autoComplete="current-password"
              value={secretInput}
              onChange={(e) => setSecretInput(e.target.value)}
              placeholder="Digite a chave de acesso..."
              className="w-full bg-vscode-bg border border-vscode-border px-3 py-2.5 rounded-md text-sm text-vscode-text placeholder:text-vscode-comment/70 focus-ring transition-colors"
            />
          </div>

          <div aria-live="polite">
            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-md border bg-red-500/10 border-red-500/40 text-red-400 text-xs flex items-center gap-2 animate-banner-in"
              >
                <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-vscode-highlight hover:bg-vscode-accentHover text-vscode-bg font-semibold py-2.5 px-4 rounded-md text-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 focus-ring"
          >
            {isSubmitting ? (
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            ) : (
              <ArrowRight size={16} aria-hidden="true" />
            )}
            <span>{isSubmitting ? "Autenticando..." : "Entrar no Painel"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 text-center text-sm text-vscode-comment">
          Carregando...
        </div>
      }
    >
      <AdminLoginContent />
    </Suspense>
  );
}
