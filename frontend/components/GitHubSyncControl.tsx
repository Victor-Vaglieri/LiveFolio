"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  RefreshCw,
  History,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from "lucide-react";

interface SyncFeedback {
  type: "success" | "error";
  message: string;
  added?: number;
  updated?: number;
}

const BACKFILL_OPTIONS = [7, 30, 90, 365] as const;

export default function GitHubSyncControl() {
  const router = useRouter();
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<SyncFeedback | null>(null);

  const runSync = async (days?: number) => {
    const actionKey = days ? `backfill-${days}` : "incremental";
    setActiveAction(actionKey);
    setFeedback(null);

    try {
      const res = await fetch("/api/admin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(days ? { days } : {}),
      });

      if (res.status === 401) {
        router.replace("/admin/login?next=/admin/tracking");
        return;
      }

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setFeedback({
          type: "error",
          message:
            typeof data?.error === "string" && data.error
              ? data.error
              : "Não foi possível executar a sincronização com o GitHub.",
        });
        return;
      }

      setFeedback({
        type: "success",
        message:
          typeof data?.message === "string" && data.message
            ? data.message
            : days
              ? `Backfill de ${days} dias concluído.`
              : "Sincronização incremental concluída.",
        added: typeof data?.added === "number" ? data.added : undefined,
        updated: typeof data?.updated === "number" ? data.updated : undefined,
      });
    } catch {
      setFeedback({
        type: "error",
        message: "Erro de conexão ao solicitar sincronização com o GitHub.",
      });
    } finally {
      setActiveAction(null);
    }
  };

  const isBusy = activeAction !== null;

  return (
    <div className="surface-card p-5 sm:p-6 rounded-lg space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-vscode-heading">
            Sincronização Manual &amp; Backfill do GitHub
          </h3>
          <p className="text-xs text-vscode-comment">
            Dispare uma coleta incremental imediata ou recupere commits históricos
            por janela de dias.
          </p>
        </div>

        <button
          type="button"
          onClick={() => runSync()}
          disabled={isBusy}
          className="inline-flex items-center justify-center gap-2 bg-vscode-highlight hover:bg-vscode-accentHover text-vscode-bg px-4 py-2 rounded-md text-sm font-semibold transition-colors duration-150 disabled:opacity-50 focus-ring shrink-0"
        >
          {activeAction === "incremental" ? (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw size={16} aria-hidden="true" />
          )}
          <span>
            {activeAction === "incremental"
              ? "Sincronizando..."
              : "Sincronizar Agora"}
          </span>
        </button>
      </div>

      <div className="border-t border-vscode-border pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-vscode-comment">
          <History size={14} className="text-vscode-highlight" aria-hidden="true" />
          <span>Backfill Histórico</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {BACKFILL_OPTIONS.map((days) => {
            const key = `backfill-${days}`;
            const isCurrent = activeAction === key;
            return (
              <button
                key={days}
                type="button"
                onClick={() => runSync(days)}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 bg-vscode-bg hover:bg-vscode-hover border border-vscode-border hover:border-vscode-highlight/50 text-vscode-text px-3 py-1.5 rounded-md text-xs font-mono transition-colors duration-150 disabled:opacity-50 focus-ring"
              >
                {isCurrent && (
                  <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                )}
                <span>{days} dias</span>
              </button>
            );
          })}
        </div>
      </div>

      <div aria-live="polite">
        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className={`px-3.5 py-2.5 rounded-md border text-xs flex flex-wrap items-center justify-between gap-2 animate-banner-in ${
              feedback.type === "success"
                ? "bg-vscode-success/10 border-vscode-success/30 text-vscode-success"
                : "bg-red-500/10 border-red-500/40 text-red-400"
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === "success" ? (
                <CheckCircle2 size={14} className="shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
              )}
              <span>{feedback.message}</span>
            </div>
            {(feedback.added !== undefined || feedback.updated !== undefined) && (
              <span className="font-mono tabular-nums text-vscode-text">
                +{feedback.added ?? 0} adicionados • {feedback.updated ?? 0}{" "}
                atualizados
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
