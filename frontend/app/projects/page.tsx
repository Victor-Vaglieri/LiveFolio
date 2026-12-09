import { getSetting } from "@/lib/settings";
import { trackVisit } from "@/lib/tracking";
import { FolderGit2, Star, ArrowUpRight, GitBranch } from "lucide-react";
import SpotlightCard from "@/components/SpotlightCard";
import MotionReveal from "@/components/MotionReveal";

export const dynamic = "force-dynamic";

interface ProjectData {
  name: string;
  full_name: string;
  description: string;
  stars: number;
  language: string;
  topics: string[];
  url: string;
  pushed_at: string | null;
}

interface LanguageTheme {
  hex: string;
  rgb: string;
}

async function getProjectData(repoPath: string): Promise<ProjectData | null> {
  try {
    const token = process.env.GITHUB_TOKEN;
    const headers: HeadersInit = {
      "User-Agent": "LiveFolio-App",
    };
    if (token) {
      headers["Authorization"] = `token ${token}`;
    }

    const res = await fetch(`https://api.github.com/repos/${repoPath.trim()}`, {
      next: { revalidate: 3600 },
      headers,
    });
    if (!res.ok) return null;
    const data = await res.json();

    return {
      name: data.name,
      full_name: data.full_name,
      description: data.description || "No description provided.",
      stars: Number(data.stargazers_count || 0),
      language: data.language || "Mixed",
      topics: Array.isArray(data.topics) ? data.topics.slice(0, 3) : [],
      url: data.html_url,
      pushed_at: typeof data.pushed_at === "string" ? data.pushed_at : null,
    };
  } catch {
    return null;
  }
}

function getLanguageTheme(lang: string): LanguageTheme {
  const themes: Record<string, LanguageTheme> = {
    Java: { hex: "#E5A952", rgb: "229 169 82" },
    Python: { hex: "#3994BC", rgb: "57 148 188" },
    TypeScript: { hex: "#38BDF8", rgb: "56 189 248" },
    Go: { hex: "#2DD4BF", rgb: "45 212 191" },
    JavaScript: { hex: "#F1E05A", rgb: "241 224 90" },
    Rust: { hex: "#E08E6D", rgb: "224 142 109" },
    Vue: { hex: "#73C991", rgb: "115 201 145" },
    HTML: { hex: "#E57A52", rgb: "229 122 82" },
    CSS: { hex: "#818CF8", rgb: "129 140 248" },
    PHP: { hex: "#818CF8", rgb: "129 140 248" },
  };
  return themes[lang] || { hex: "#3994BC", rgb: "57 148 188" };
}

function formatUpdatedDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: { ref?: string; source?: string };
}) {
  const source = searchParams.ref || searchParams.source || null;
  await trackVisit(source, "/projects");

  const projectsCsv = await getSetting("featured_projects", "");
  const projectPaths = projectsCsv
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p !== "");

  const projects = (await Promise.all(projectPaths.map((path) => getProjectData(path)))).filter(
    (p): p is ProjectData => p !== null
  );

  return (
    <div className="max-w-6xl page-container animate-fade-up">
      <header className="space-y-2 border-b border-vscode-border pb-6">
        <div className="flex items-center gap-2 text-vscode-comment font-mono text-xs">
          <FolderGit2 size={14} className="text-vscode-highlight" aria-hidden="true" />
          <span>{"// projects.md — Featured Repositories & Systems"}</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-vscode-heading">Projects</h1>
        <p className="text-sm text-vscode-comment">
          Selected back-end services, data pipelines, and applied AI systems hosted on GitHub.
        </p>
      </header>

      {projects.length === 0 ? (
        <div className="surface-card text-center py-16 px-6 border-dashed rounded-lg">
          <p className="text-vscode-comment text-sm">
            No featured projects configured yet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {projects.map((project, idx) => {
            const langTheme = getLanguageTheme(project.language);
            const updatedLabel = formatUpdatedDate(project.pushed_at);

            return (
              <MotionReveal key={project.full_name} delay={Math.min(idx, 8) * 55}>
                <SpotlightCard
                  href={project.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group rounded-lg flex flex-col h-full"
                >
                  {/* Dark-native technical visual header with micro-grid + language radial wash */}
                  <div className="relative overflow-hidden project-header-grid border-b border-vscode-border/80 px-5 pt-4 pb-4 bg-vscode-bg/55">
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
                      style={{
                        background: `linear-gradient(90deg, ${langTheme.hex} 0%, ${langTheme.hex}66 55%, transparent 100%)`,
                      }}
                      aria-hidden="true"
                    />
                    <div
                      className="pointer-events-none absolute -top-10 -right-8 w-44 h-32 rounded-full blur-2xl opacity-75"
                      style={{
                        background: `radial-gradient(circle, rgb(${langTheme.rgb} / 0.24) 0%, transparent 72%)`,
                      }}
                      aria-hidden="true"
                    />

                    <div className="relative z-10 flex items-center justify-between gap-2 mb-3.5">
                      <span className="inline-flex items-center gap-2 text-[11px] font-mono px-2 py-0.5 rounded-md bg-vscode-bg/85 border border-vscode-border/90 text-vscode-text">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: langTheme.hex,
                            boxShadow: `0 0 8px rgb(${langTheme.rgb} / 0.7)`,
                          }}
                          aria-hidden="true"
                        />
                        <span>{project.language}</span>
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums bg-vscode-bg/85 px-2 py-0.5 rounded-md border border-vscode-border/90 text-vscode-heading">
                          <Star size={11} className="text-amber-400" aria-hidden="true" />
                          <span>{project.stars}</span>
                        </span>
                        {updatedLabel && (
                          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-vscode-comment bg-vscode-bg/75 px-2 py-0.5 rounded-md border border-vscode-border/70">
                            <GitBranch size={10} aria-hidden="true" />
                            <span>{updatedLabel}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="relative z-10 flex items-start gap-3 min-w-0">
                      <div
                        className="p-2 rounded-md border shrink-0 transition-colors"
                        style={{
                          backgroundColor: `rgb(${langTheme.rgb} / 0.12)`,
                          borderColor: `rgb(${langTheme.rgb} / 0.34)`,
                          color: langTheme.hex,
                        }}
                      >
                        <FolderGit2 size={17} aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-semibold text-base text-vscode-heading group-hover:text-sky-300 transition-colors truncate">
                          {project.name}
                        </h2>
                        <p className="text-xs font-mono text-vscode-comment truncate mt-0.5">
                          {project.full_name}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Body */}
                  <div className="relative z-10 p-5 flex flex-col flex-1 gap-4">
                    <p className="text-sm text-vscode-text/90 leading-relaxed flex-1 font-normal text-left">
                      {project.description}
                    </p>

                    {project.topics.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {project.topics.map((topic) => (
                          <span
                            key={topic}
                            className="text-xs font-mono px-2 py-0.5 rounded-md bg-vscode-bg/90 border border-vscode-border text-vscode-comment group-hover:border-vscode-border/90"
                          >
                            {topic}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="pt-3.5 flex items-center justify-between border-t border-vscode-border/80">
                      <span className="text-[11px] font-mono text-vscode-comment">github.com</span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-vscode-text group-hover:text-sky-300 transition-colors">
                        <span>View repository</span>
                        <ArrowUpRight
                          size={14}
                          className="text-vscode-comment group-hover:text-sky-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-focus-visible:translate-x-0.5 group-focus-visible:-translate-y-0.5"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </div>
                  <span className="sr-only">(opens in a new tab)</span>
                </SpotlightCard>
              </MotionReveal>
            );
          })}
        </div>
      )}

      <footer className="pt-6 border-t border-vscode-border text-center">
        <p className="text-xs font-mono tabular-nums text-vscode-comment">
          {projects.length} {projects.length === 1 ? "repository" : "repositories"} listed
        </p>
      </footer>
    </div>
  );
}
