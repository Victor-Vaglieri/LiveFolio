"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Loader2 } from "lucide-react";

export default function AdminLogoutButton() {
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await fetch("/api/admin/session", { method: "DELETE" });
    } finally {
      router.replace("/admin/login");
      router.refresh();
    }
  };

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={isLoggingOut}
      className="inline-flex items-center justify-center gap-2 bg-vscode-bg hover:bg-vscode-hover border border-vscode-border text-vscode-text px-3.5 py-2 rounded-md text-sm font-medium transition-colors duration-150 disabled:opacity-50 focus-ring shrink-0"
    >
      {isLoggingOut ? (
        <Loader2 size={16} className="animate-spin" aria-hidden="true" />
      ) : (
        <LogOut size={16} aria-hidden="true" />
      )}
      <span>{isLoggingOut ? "Saindo..." : "Sair"}</span>
    </button>
  );
}
