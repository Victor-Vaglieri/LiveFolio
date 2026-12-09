import { getSetting } from "@/lib/settings";
import { trackVisit } from "@/lib/tracking";
import { FolderGit2, Star, ArrowUpRight } from "lucide-react";

export const dynamic = "force-dynamic";

interface ProjectData {
  name: string;
  full_name: string;
  description: string;
  stars: number;
  language: string;
  topics: string[];
  url: string;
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
    };
  } catch {
    return null;
  }
}

function getLanguageColor(lang: string) {
  const colors: Record<string, string> = {
    TypeScript: "#3178c6",
    JavaScript: "#f1e05a",
    Python: "#3572A5",
    Java: "#b07219",
    HTML: "#e34c26",
    CSS: "#563d7c",
    PHP: "#4F5D95",
    Ruby: "#701516",
    Go: "#00ADD8",
    Rust: "#dea584",
    Vue: "#41b883",
    Mixed: "#8b949e",
  };
  return colors[lang] || "#8b949e";
}

const STAGGER_CLASSES = [
  "stagger-1",
  "stagger-2",
  "stagger-3",
  "stagger-4",
  "stagger-5",
  "stagger-6",
  "stagger-7",
  "stagger-8",
];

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
          <FolderGit2 size={14} aria-hidden="true" />
          <span>{"// projects.md — Featured Repositories & Systems"}</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-vscode-text">Projects</h1>
        <p className="text-sm text-vscode-comment">
          Selected back-end services, data pipelines, and applied AI systems hosted on GitHub.
        </p>
      </header>

      {projects.length === 0 ? (
        <div className="text-center py-16 px-6 border border-dashed border-vscode-border rounded-lg bg-vscode-sidebar/40">
          <p className="text-vscode-comment text-sm">
            No featured projects configured yet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {projects.map((project, idx) => (
            <a
              key={project.full_name}
              href={project.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`group border border-vscode-border rounded-lg bg-vscode-sidebar/80 hover:bg-vscode-surface2/70 hover:border-vscode-highlight/60 transition-colors duration-150 flex flex-col p-5 gap-4 focus-ring animate-fade-up ${
                idx < STAGGER_CLASSES.length ? STAGGER_CLASSES[idx] : ""
              }`}
            >
              {/* Dark-native technical header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="p-2 rounded-md bg-vscode-bg border border-vscode-border group-hover:border-vscode-highlight/50 transition-colors shrink-0">
                    <FolderGit2 size={18} className="text-vscode-highlight" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-semibold text-base text-vscode-text group-hover:text-vscode-highlight transition-colors truncate">
                      {project.name}
                    </h2>
                    <p className="text-xs font-mono text-vscode-comment truncate mt-0.5">
                      {project.full_name}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-xs text-vscode-comment font-mono tabular-nums bg-vscode-bg px-2 py-1 rounded-md border border-vscode-border shrink-0">
                  <Star size={12} className="text-vscode-icon-stats" aria-hidden="true" />
                  <span>{project.stars}</span>
                </div>
              </div>

              <p className="text-sm text-vscode-text/90 leading-relaxed flex-1 font-normal text-left">
                {project.description}
              </p>

              {project.topics.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {project.topics.map((topic) => (
                    <span
                      key={topic}
                      className="text-xs font-mono px-2 py-0.5 rounded-md bg-vscode-bg border border-vscode-border text-vscode-comment"
                    >
                      {topic}
                    </span>
                  ))}
                </div>
              )}

              <div className="pt-3.5 flex items-center justify-between border-t border-vscode-border">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: getLanguageColor(project.language) }}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium text-vscode-comment">
                    {project.language}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-vscode-comment group-hover:text-vscode-highlight transition-colors">
                  <span>View repo</span>
                  <ArrowUpRight
                    size={15}
                    className="transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-focus-visible:translate-x-0.5 group-focus-visible:-translate-y-0.5"
                    aria-hidden="true"
                  />
                </span>
              </div>
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          ))}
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
