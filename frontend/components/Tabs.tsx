"use client";

import { usePathname } from "next/navigation";
import { FileCode, FileText, Target, BarChart3, Terminal } from "lucide-react";
import Link from "next/link";

export default function Tabs() {
  const pathname = usePathname();

  const files = [
    { name: "about.md", icon: FileText, iconColor: "text-vscode-icon-md", href: "/" },
    { name: "projects.md", icon: FileCode, iconColor: "text-vscode-icon-code", href: "/projects" },
    { name: "stats.json", icon: BarChart3, iconColor: "text-vscode-icon-json", href: "/stats" },
    { name: "activity.log", icon: Terminal, iconColor: "text-vscode-icon-log", href: "/activity" },
    { name: "goals.md", icon: Target, iconColor: "text-vscode-icon-goal", href: "/goals" },
  ];

  return (
    <nav
      aria-label="Open tabs"
      className="h-10 bg-vscode-tab flex items-stretch border-b border-vscode-border shrink-0 overflow-x-auto whitespace-nowrap scrollbar-none"
    >
      {files.map((file) => {
        const Icon = file.icon;
        const isActive = pathname === file.href;

        return (
          <Link
            key={file.href}
            href={file.href}
            aria-current={isActive ? "page" : undefined}
            className={`relative shrink-0 flex items-center px-3.5 sm:px-4 border-r border-r-vscode-border text-xs sm:text-[13px] font-mono gap-2 transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vscode-highlight ${
              isActive
                ? "bg-vscode-bg text-vscode-heading font-medium"
                : "text-vscode-comment hover:text-vscode-text hover:bg-vscode-hover/60"
            }`}
          >
            {isActive && (
              <span
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-vscode-highlight shadow-[0_1px_10px_rgba(57,148,188,0.28)]"
                aria-hidden="true"
              />
            )}
            <Icon size={14} className={file.iconColor} aria-hidden="true" />
            <span>{file.name}</span>
          </Link>
        );
      })}
    </nav>
  );
}
