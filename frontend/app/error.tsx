"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[LiveFolio Route Error]", error);
  }, [error]);

  return (
    <div className="max-w-xl mx-auto py-20 px-4 text-center space-y-5 animate-fade-up">
      <div className="w-12 h-12 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto">
        <AlertTriangle size={24} className="text-red-400" aria-hidden="true" />
      </div>

      <div className="space-y-2">
        <p className="text-xs font-mono text-vscode-comment">{"// runtime_error"}</p>
        <h1 className="text-2xl font-bold text-vscode-heading">Something went wrong</h1>
        <p className="text-sm text-vscode-comment leading-relaxed">
          An unexpected error occurred while loading this view. You can retry the request without
          leaving the page.
        </p>
      </div>

      <div>
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-vscode-highlight hover:bg-vscode-accentHover text-vscode-bg text-sm font-semibold transition-colors duration-150 focus-ring"
        >
          <RotateCcw size={15} aria-hidden="true" />
          <span>Try again</span>
        </button>
      </div>
    </div>
  );
}
