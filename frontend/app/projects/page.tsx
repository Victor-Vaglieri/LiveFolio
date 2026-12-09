import { getSetting } from '@/lib/settings';
import { trackVisit } from '@/lib/tracking';
import { FolderGit2, Star, Code2, ExternalLink } from 'lucide-react';

export const dynamic = 'force-dynamic';

interface ProjectData {
  name: string;
  full_name: string;
  description: string;
  stars: number;
  language: string;
  url: string;
  image: string;
}

async function getProjectData(repoPath: string): Promise<ProjectData | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${repoPath.trim()}`, {
      next: { revalidate: 3600 }
    });
    if (!res.ok) return null;
    const data = await res.json();
    
    return {
      name: data.name,
      full_name: data.full_name,
      description: data.description || "No description provided.",
      stars: data.stargazers_count,
      language: data.language || "Mixed",
      url: data.html_url,
      image: `https://opengraph.githubassets.com/1/${repoPath.trim()}`
    };
  } catch (e) {
    return null;
  }
}

function getLanguageColor(lang: string) {
  const colors: Record<string, string> = {
    TypeScript: '#3178c6',
    JavaScript: '#f1e05a',
    Python: '#3572A5',
    Java: '#b07219',
    HTML: '#e34c26',
    CSS: '#563d7c',
    PHP: '#4F5D95',
    Ruby: '#701516',
    Go: '#00ADD8',
    Rust: '#dea584',
    Vue: '#41b883',
    Mixed: '#8b949e',
  };
  return colors[lang] || '#8b949e';
}

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: { ref?: string; source?: string };
}) {
  const source = searchParams.ref || searchParams.source || null;
  await trackVisit(source, '/projects');

  const projectsCsv = await getSetting('featured_projects', '');
  const projectPaths = projectsCsv.split(',').filter(p => p.trim() !== '');
  
  const projects = (await Promise.all(
    projectPaths.map(path => getProjectData(path))
  )).filter((p): p is ProjectData => p !== null);

  return (
    <div className="max-w-6xl page-container font-sans">
      <header className="section-container border-b border-vscode-border pb-6">
        <div className="flex items-center gap-2 text-vscode-comment font-mono">
          <FolderGit2 size={16} />
          <span>// projects.md - All projects and open source contributions</span>
        </div>
        <h1 className="text-3xl font-bold text-vscode-highlight">Projects</h1>
      </header>

      {projects.length === 0 ? (
        <div className="text-center py-20 border border-dashed border-vscode-border rounded-lg">
           <p className="text-vscode-comment italic">Nenhum projeto configurado no painel admin.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {projects.map((project) => (
            <a 
              key={project.full_name} 
              href={project.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative border border-vscode-border rounded-xl bg-vscode-sidebar/20 hover:border-vscode-highlight transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_0_25px_-5px_rgb(var(--accent))] hover:z-20 flex flex-col p-6 space-y-4 overflow-hidden"
            >
              {/* Background watermark */}
              <div className="absolute -bottom-6 -right-6 opacity-[0.02] group-hover:opacity-[0.04] transition-opacity duration-500 pointer-events-none transform group-hover:scale-110 group-hover:rotate-6">
                 <Code2 size={140} />
              </div>
              
              {/* Project Image Header */}
              <div className="relative w-full h-32 mb-1 rounded-lg overflow-hidden border border-vscode-border/50 group-hover:border-vscode-highlight/50 transition-colors z-10 hidden sm:block">
                {/* We use standard img since it's an external dynamic URL and next/image might require config domains */}
                <img 
                  src={project.image} 
                  alt={project.name} 
                  className="w-full h-full object-cover opacity-80 group-hover:opacity-100 group-hover:scale-105 transition-all duration-500"
                />
              </div>
              
              <div className="flex justify-between items-start gap-3 relative z-10 pt-2">
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <div className="p-2 rounded-md bg-vscode-bg border border-vscode-border group-hover:border-vscode-highlight transition-colors shadow-sm group-hover:shadow-[0_0_10px_rgb(var(--accent))]">
                     <FolderGit2 size={18} className="text-vscode-highlight flex-shrink-0" />
                  </div>
                  <h3 className="font-bold text-[17px] text-vscode-highlight truncate group-hover:text-vscode-text transition-colors">
                    {project.name}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-vscode-comment font-mono bg-vscode-bg px-2.5 py-1 rounded border border-vscode-border flex-shrink-0 shadow-sm">
                   <Star size={13} className="text-yellow-500/80 group-hover:text-yellow-500 group-hover:drop-shadow-[0_0_5px_rgba(234,179,8,0.8)] transition-all" />
                   {project.stars}
                </div>
              </div>

              <p className="text-[15px] text-vscode-text/80 leading-relaxed flex-1 relative z-10 font-light text-justify">
                {project.description}
              </p>

              <div className="pt-5 flex items-center justify-between border-t border-vscode-border/40 relative z-10">
                <div className="flex items-center gap-2.5">
                  <span 
                    className="w-2.5 h-2.5 rounded-full shadow-sm" 
                    style={{ backgroundColor: getLanguageColor(project.language) }}
                  />
                  <span className="text-[12px] font-semibold text-vscode-comment uppercase tracking-widest">
                    {project.language}
                  </span>
                </div>
                <div className="flex items-center text-vscode-comment group-hover:text-vscode-highlight transition-colors">
                  <ExternalLink size={16} className="opacity-40 group-hover:opacity-100 transition-opacity" />
                </div>
              </div>
            </a>
          ))}
        </div>
      )}

      <footer className="pt-10 border-t border-vscode-border/30 text-center">
         <p className="text-[10px] text-vscode-comment uppercase tracking-[0.2em]">
            &gt; TOTAL_PROJECTS_LISTED: {projects.length} | SYSTEM_READY
         </p>
      </footer>
    </div>
  );
}
