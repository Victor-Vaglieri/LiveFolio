import { db } from '@/lib/db';
import { trackVisit } from '@/lib/tracking';
import { Terminal, FolderGit2, Cpu } from 'lucide-react';
import { getRepoStack } from '@/lib/stacks';

export const dynamic = 'force-dynamic';

const GITHUB_USERNAME = process.env.GITHUB_USERNAME || 'Victor-Vaglieri';

async function getRepoLanguages(repoFullName: string) {
  try {
    const localStack = getRepoStack(repoFullName);
    if (localStack.length > 0) return localStack;

    const token = process.env.GITHUB_TOKEN;
    const headers: HeadersInit = {
      'User-Agent': 'LiveFolio-App'
    };

    if (token) {
      headers['Authorization'] = `token ${token}`;
    }

    const res = await fetch(`https://api.github.com/repos/${repoFullName}/languages`, {
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(2000),
      headers
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Object.keys(data);
  } catch (e) {
    return [];
  }
}

async function getLatestEvents() {
  try {
    const res = await db.query(`
      SELECT repo, author, branch, payload, created_at as db_timestamp 
      FROM github_events 
      ORDER BY COALESCE(payload->>'created_at', payload->'head_commit'->>'timestamp', created_at::text) DESC 
      LIMIT 100
    `);

    return res.rows.map(row => {
      const p = row.payload;

      const message = 
        p?.head_commit?.message || 
        p?.payload?.commits?.[0]?.message || 
        p?.commits?.[0]?.message ||
        p?.message ||
        (p?.payload?.head ? `Push: ${p.payload.head.substring(0, 7)}` : null) ||
        (p?.head ? `Push: ${p.head.substring(0, 7)}` : null) ||
        'Initial commit or system event';

      const rawDate = p?.created_at || 
                      (p?.head_commit && p.head_commit.timestamp) || 
                      p?.pushed_at || 
                      row.db_timestamp;
      
      const timestamp = new Date(rawDate).getTime() / 1000;

      return {
        repo: row.repo,
        author: row.author,
        branch: row.branch || 'main',
        message: message,
        timestamp: timestamp,
        type: 'DATABASE_HISTORY'
      };
    });
  } catch (e) {
    console.error('[ERRO] Falha ao buscar eventos do Supabase:', e);
    return [];
  }
}

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: { ref?: string; source?: string };
}) {
  const source = searchParams.ref || searchParams.source || null;
  await trackVisit(source, '/activity');

  const allEvents = await getLatestEvents();
  
  const sortedEvents = allEvents.sort((a, b) => b.timestamp - a.timestamp);

  const groupedEvents = sortedEvents.reduce((acc: any, event: any) => {
    if (!acc[event.repo]) acc[event.repo] = [];
    acc[event.repo].push(event);
    return acc;
  }, {});

  return (
    <div className="max-w-5xl page-container font-mono">
      <div className="section-container border-b border-vscode-border pb-6">
        <div className="flex items-center gap-2 text-vscode-comment">
          <Terminal size={16} />
          <span>// activity.log - Real-time Telemetry</span>
        </div>
        <div className="pl-6 space-y-2">
          <p className="text-[13px] text-vscode-text/70">
            <span className="text-vscode-highlight">user:</span> {GITHUB_USERNAME.toLowerCase()} | 
            <span className="text-vscode-highlight ml-2">status:</span> tracking_active
          </p>
        </div>
      </div>

      <div className="section-container">
        {Object.keys(groupedEvents).length === 0 && (
          <p className="text-vscode-comment italic text-sm text-center">Nenhum log persistente detectado.</p>
        )}
        
        {await Promise.all(Object.entries(groupedEvents).map(async ([repo, repoEvents]: [string, any]) => {
          const stack = await getRepoLanguages(repo);
          return (
            <section key={repo} className="section-container">
              <div className="bg-vscode-sidebar/30 p-3 rounded border border-vscode-border space-y-3">
                <div className="flex items-center gap-2 text-vscode-highlight">
                  <FolderGit2 size={18} />
                  <h2 className="text-lg font-bold">{repo}</h2>
                  <span className="text-[10px] bg-vscode-highlight text-vscode-bg px-2 py-0.5 rounded-full uppercase ml-auto">
                    {repoEvents.length} eventos
                  </span>
                </div>
                
                <div className="flex items-center gap-2 flex-wrap">
                  <Cpu size={12} className="text-vscode-comment" />
                  <span className="text-[11px] text-vscode-comment uppercase font-bold mr-2">Stack:</span>
                  {stack.length > 0 ? stack.slice(0, 5).map((tech) => (
                    <span key={tech} className="text-[10px] px-1.5 py-0.5 border border-vscode-border rounded bg-vscode-bg text-vscode-text/70">
                      {tech}
                    </span>
                  )) : <span className="text-[10px] text-vscode-comment italic">Stack indisponível</span>}
                </div>
              </div>

              <div className="relative pl-6 space-y-3 border-l-2 border-vscode-highlight/20 ml-2 mt-4">
                {repoEvents.slice(0, 10).map((event: any, i: number) => (
                  <div key={i} className="group relative text-[13px] hover:bg-vscode-sidebar/40 p-3 rounded-lg transition-all border border-transparent hover:border-vscode-border/50 items-start">
                    {/* Glowing dot on the line */}
                    <div className="absolute -left-[33px] top-4 w-4 h-4 rounded-full border-[3px] border-vscode-bg bg-vscode-comment group-hover:bg-vscode-success transition-all duration-300 group-hover:shadow-[0_0_12px_rgba(40,167,69,1)]" />
                    
                    <div className="flex flex-col gap-1.5 w-full">
                      <div className="flex items-center gap-2 flex-wrap font-mono text-[11px]">
                        <span className="text-vscode-success/80 font-bold">
                          [{new Date(event.timestamp * 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}]
                        </span>
                        <span className="text-vscode-string font-medium">@{event.author}</span>
                        <span className="text-vscode-text/50">pushed to</span>
                        <span className="text-vscode-highlight bg-vscode-highlight/10 px-1.5 py-0.5 rounded border border-vscode-highlight/20">
                          {event.branch.replace('refs/heads/', '')}
                        </span>
                      </div>
                      <div className="text-vscode-text/90 pl-3 border-l-2 border-vscode-border/50 ml-1 mt-1 font-light">
                        {event.message}
                      </div>
                    </div>
                  </div>
                ))}
                {repoEvents.length > 10 && (
                   <div className="text-xs text-vscode-comment italic pl-3 pb-2 pt-2 -ml-[2px] opacity-60">
                     ...e mais {repoEvents.length - 10} eventos antigos ocultos.
                   </div>
                )}
              </div>
            </section>
          );
        }))}
      </div>
    </div>
  );
}
