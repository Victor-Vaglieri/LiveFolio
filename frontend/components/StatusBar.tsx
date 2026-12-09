import { GitBranch, Github } from "lucide-react";

const GITHUB_USERNAME = process.env.GITHUB_USERNAME || "Victor-Vaglieri";

export default function StatusBar() {
  return (
    <footer className="h-7 bg-vscode-statusBar border-t border-vscode-border text-xs font-mono flex items-center px-3 justify-between gap-3 text-vscode-comment shrink-0">
      <div className="flex items-center gap-4 min-w-0">
        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
          <GitBranch size={13} className="text-vscode-highlight" aria-hidden="true" />
          <span className="text-vscode-text">main</span>
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
            <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-vscode-success opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-vscode-success" />
          </span>
          <span className="truncate text-vscode-text/90">Event Telemetry</span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <Github size={13} aria-hidden="true" />
        <span className="hidden sm:inline text-vscode-text/90">{GITHUB_USERNAME}</span>
        <span className="sm:hidden">GitHub</span>
      </div>
    </footer>
  );
}
