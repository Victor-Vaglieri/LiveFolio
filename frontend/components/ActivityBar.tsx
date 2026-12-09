"use client";

import { Files, GitBranch, LayoutDashboard, FolderKanban, Target } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function ActivityBar() {
  const pathname = usePathname();

  const items = [
    { icon: Files, label: "About", href: "/" },
    { icon: FolderKanban, label: "Projects", href: "/projects" },
    { icon: LayoutDashboard, label: "Stats", href: "/stats" },
    { icon: GitBranch, label: "Activity", href: "/activity" },
    { icon: Target, label: "Goals", href: "/goals" },
  ];

  return (
    <aside className="hidden md:flex w-12 shrink-0 bg-vscode-activityBar border-r border-vscode-border flex-col items-center py-2">
      <nav aria-label="Primary sections" className="flex flex-col items-center gap-1 w-full">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;

          return (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
              aria-label={item.label}
              aria-current={isActive ? "page" : undefined}
              className={`relative w-full h-11 flex items-center justify-center border-l-2 transition-all duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vscode-highlight ${
                isActive
                  ? "border-vscode-highlight text-vscode-heading bg-vscode-highlight/[0.12]"
                  : "border-transparent text-vscode-comment hover:text-vscode-heading hover:bg-vscode-hover/65"
              }`}
            >
              <Icon
                size={20}
                className={isActive ? "text-sky-300" : "transition-colors"}
                aria-hidden="true"
              />
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
