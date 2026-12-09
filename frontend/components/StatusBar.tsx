import { GitBranch, Github } from "lucide-react";

const GITHUB_USERNAME = process.env.GITHUB_USERNAME || "Victor-Vaglieri";

export default function StatusBar() {
  return (
    <footer className="h-7 bg-vscode-statusBar border-t border-vscode-border text-xs font-mono flex items-center px-3 justify-between gap-3 text-vscode-comment shrink-0">
      <div className="flex items-center gap-4 min-w-0">
        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
          <GitBranch size={13} aria-hidden="true" />
          <span>main</span>
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2 h-2 rounded-full bg-vscode-success animate-status-pulse shrink-0"
            aria-hidden="true"
          />
          <span className="truncate">Event Telemetry</span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <Github size={13} aria-hidden="true" />
        <span className="hidden sm:inline">{GITHUB_USERNAME}</span>
        <span className="sm:hidden">GitHub</span>
      </div>
    </footer>
  );
}
