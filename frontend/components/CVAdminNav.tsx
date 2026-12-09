"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Home, Upload, LayoutList, Target, BookOpen, ArrowLeft } from "lucide-react";

export default function CVAdminNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const secret = searchParams.get("secret");
  const secretQuery = secret ? `?secret=${encodeURIComponent(secret)}` : "";

  const links = [
    { name: "Início", href: "/admin/cv", icon: Home },
    { name: "Upload", href: "/admin/cv/upload", icon: Upload },
    { name: "Base", href: "/admin/cv/manage", icon: LayoutList },
    { name: "Match", href: "/admin/cv/match", icon: Target },
    { name: "Skills", href: "/admin/cv/skills", icon: BookOpen },
  ];

  return (
    <nav
      aria-label="Navegação do módulo CV ATS"
      className="bg-vscode-sidebar border-b border-vscode-border -mx-4 sm:-mx-6 -mt-4 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 sticky -top-4 z-30"
    >
      <div className="flex items-center gap-3 shrink-0">
        <Link
          href={`/admin/tracking${secretQuery}`}
          className="inline-flex items-center justify-center w-9 h-9 rounded-md text-vscode-comment hover:text-vscode-text hover:bg-vscode-hover transition-colors duration-150 focus-ring"
          title="Voltar ao Painel Geral"
          aria-label="Voltar ao Painel Geral"
        >
          <ArrowLeft size={18} aria-hidden="true" />
        </Link>
        <span className="text-vscode-comment text-xs font-mono font-semibold uppercase tracking-wider hidden md:inline">
          CV ATS
        </span>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto whitespace-nowrap scrollbar-none">
        {links.map((link) => {
          const Icon = link.icon;
          const isActive = pathname === link.href;

          return (
            <Link
              key={link.href}
              href={`${link.href}${secretQuery}`}
              aria-current={isActive ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium border transition-colors duration-150 focus-ring shrink-0 ${
                isActive
                  ? "bg-vscode-highlight/15 text-vscode-highlight border-vscode-highlight/40"
                  : "border-transparent text-vscode-comment hover:text-vscode-text hover:bg-vscode-hover"
              }`}
            >
              <Icon size={15} aria-hidden="true" />
              <span className="hidden sm:inline">{link.name}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
