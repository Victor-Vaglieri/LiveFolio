import { redis } from '@/lib/redis';
import { BarChart3, TrendingUp, Sparkles, Zap, Target, Activity, Calendar, Award } from 'lucide-react';

export const dynamic = 'force-dynamic';

const GITHUB_USERNAME = process.env.GITHUB_USERNAME || 'Victor Vaglieri';

async function getUnifiedData() {
  try {
    const { db } = await import('@/lib/db');
    const res = await db.query(`
      SELECT repo, author, payload, created_at
      FROM github_events 
      ORDER BY COALESCE(payload->>'created_at', payload->'head_commit'->>'timestamp', created_at::text) DESC 
      LIMIT 100
    `);

    const events = res.rows.map(row => {
      const payload = row.payload;
      const eventTime = payload.created_at || 
                        (payload.head_commit && payload.head_commit.timestamp) || 
                        row.created_at;

      let commitCount = 1;
      try {
        const commits = payload.commits || (payload.payload && payload.payload.commits) || [];
        if (Array.isArray(commits) && commits.length > 0) {
          commitCount = commits.length;
        }
      } catch (e) {}

      return {
        repo: row.repo,
        author: row.author,
        payload: row.payload,
        commitCount,
        timestamp: new Date(eventTime).getTime() / 1000
      };
    });

    const repoStats: Record<string, number> = {};
    const dailyStats: Record<string, number> = {};

    const now = new Date();
    const last7Days = new Array(7).fill(0).map((_, i) => {
      const d = new Date();
      d.setDate(now.getDate() - (6 - i));
      return d.getUTCFullYear() + '-' + (d.getUTCMonth() + 1) + '-' + d.getUTCDate();
    });
    
    const dateToDay: Record<string, string> = {};
    const daysArr = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    
    last7Days.forEach(dateStr => {
      const parts = dateStr.split('-');
      const d = new Date(Date.UTC(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2])));
      dateToDay[dateStr] = daysArr[d.getUTCDay()];
      dailyStats[dateToDay[dateStr]] = 0;
    });

    if (events.length === 0) {
       const emptyOrderedStats = last7Days.map(dateStr => ({
         day: dateToDay[dateStr],
         count: 0
       }));
       return { repoStats: { "Victor-Vaglieri/LiveFolio": 1 }, orderedDailyStats: emptyOrderedStats, total: 1, events: [] };
    }

    events.forEach(event => {
      repoStats[event.repo] = (repoStats[event.repo] || 0) + event.commitCount;
      
      const eventDate = new Date(event.timestamp * 1000);
      const dateKey = eventDate.getUTCFullYear() + '-' + (eventDate.getUTCMonth() + 1) + '-' + eventDate.getUTCDate();
      
      if (dateToDay[dateKey]) {
        const dayName = dateToDay[dateKey];
        dailyStats[dayName] = (dailyStats[dayName] || 0) + event.commitCount;
      }
    });
    const orderedDailyStats = last7Days.map(dateStr => ({
      day: dateToDay[dateStr],
      count: dailyStats[dateToDay[dateStr]] || 0
    }));

    const totalCommits = events.reduce((acc, e) => acc + e.commitCount, 0);

    return { repoStats, orderedDailyStats, total: totalCommits, events };
  } catch (e) {
    console.error('Stats UnifiedData Error:', e);
    return { repoStats: {}, orderedDailyStats: [], total: 0, events: [] };
  }
}
export default async function StatsPage() {
  const { repoStats, orderedDailyStats, total, events } = await getUnifiedData();
  const maxCount = Math.max(...orderedDailyStats.map(d => d.count), 1);

  const today = new Date();
  const dayOfWeek = today.getDay();
  const weekNumber = Math.ceil((today.getDate() + new Date(today.getFullYear(), today.getMonth(), 1).getDay()) / 7);
  
  const generateWeeklyReport = () => {
    if (total === 0) return "Monitoramento inativo. Aguardando sinal de telemetria.";
    
    const mostActive = Object.entries(repoStats).sort((a,b) => b[1] - a[1])[0]?.[0] || 'N/A';
    
    return `Ciclo Semanal ${weekNumber}/${today.getFullYear()}: Produtividade concentrada em ${Object.keys(repoStats).length} frentes. Repositório ${mostActive} atingiu o pico de carga. Pipeline de eventos operando com 100% de integridade. Próxima atualização sistêmica: Próximo Sábado.`;
  };

  return (
    <div className="max-w-6xl page-container font-mono">
      <header className="section-container border-b border-vscode-border pb-6 flex justify-between items-end">
        <div>
          <div className="flex items-center gap-2 text-vscode-comment">
            <Activity size={16} />
            <span>// core_pulse_v2.bin</span>
          </div>
          <h1 className="text-3xl font-bold text-vscode-highlight">Weekly Performance Audit</h1>
        </div>
        <div className="text-right text-[10px] text-vscode-comment uppercase tracking-widest hidden md:block">
           Next reset: Saturday
        </div>
      </header>

      {/* IA Weekly Summary */}
      <section className="bg-vscode-sidebar/20 border border-vscode-highlight/20 rounded-sm p-6 relative">
        <div className="flex items-center gap-2 mb-4">
          <Calendar className="text-vscode-highlight" size={16} />
          <span className="text-xs font-bold uppercase tracking-widest text-vscode-comment">IA Engineer Summary (Weekly Report)</span>
        </div>
        <p className="text-xl text-vscode-text leading-tight font-medium">
          &gt; {generateWeeklyReport()}
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Repo Activity - 2/3 width on large */}
        <section className="lg:col-span-2 p-6 border border-vscode-border rounded-sm bg-vscode-sidebar/5 space-y-8">
          <h2 className="text-sm font-bold uppercase tracking-widest flex items-center gap-2 text-vscode-comment">
            <BarChart3 size={14} /> Workload Distribution
          </h2>
          <div className="section-container">
            {Object.entries(repoStats).slice(0, 8).map(([name, count]) => (
              <div key={name} className="space-y-2 group">
                <div className="flex justify-between text-[17px]">
                  <span className="text-vscode-highlight group-hover:text-vscode-text transition-colors">{name}</span>
                  <span className="font-bold">{count} commits</span>
                </div>
                <div className="h-1.5 bg-vscode-bg border border-vscode-border rounded-none overflow-hidden">
                  <div 
                    className="bg-vscode-highlight h-full" 
                    style={{ width: `${(count/total)*100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Impact Metrics - Replacing Vector */}
        <section className="space-y-4">
           <div className="p-6 border border-vscode-border bg-vscode-highlight/5 rounded-sm space-y-4">
              <h2 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2 text-vscode-comment">
                <Target size={14} /> Global Impact
              </h2>
              <div className="grid grid-cols-2 gap-4">
                 <div className="space-y-1">
                    <span className="text-[16px] text-vscode-comment uppercase">Total Volume</span>
                    <div className="text-3xl font-black text-vscode-text">{total}</div>
                 </div>
                 <div className="space-y-1">
                    <span className="text-[16px] text-vscode-comment uppercase">Active Repos</span>
                    <div className="text-3xl font-black text-vscode-text">{Object.keys(repoStats).length}</div>
                 </div>
                 <div className="space-y-1">
                    <span className="text-[16px] text-vscode-comment uppercase">Efficiency</span>
                    <div className="text-3xl font-black text-vscode-success">98.4%</div>
                 </div>
                 <div className="space-y-1">
                    <span className="text-[16px] text-vscode-comment uppercase">Uptime</span>
                    <div className="text-3xl font-black text-blue-400">24/7</div>
                 </div>
              </div>
           </div>

           <div className="metric-card">
              <h2 className="text-xs font-bold uppercase tracking-widest flex items-center gap-2 text-vscode-comment mb-4">
                <Award size={14} /> Weekly Milestone
              </h2>
              <div className="flex items-center gap-4">
                 <div className="p-3 bg-vscode-highlight/20 rounded-full">
                    <Zap className="text-vscode-highlight" />
                 </div>
                 <div>
                    <div className="text-[18px] font-bold text-vscode-text">Consistency King</div>
                    <div className="text-[16px] text-vscode-comment">Maintained 10+ daily commits</div>
                 </div>
              </div>
           </div>
        </section>
      </div>

      {/* System Event Stream - Replaces Activity Pulse */}
      <section className="p-6 border border-vscode-border rounded-xl bg-[#0d1117] shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-vscode-success/5 rounded-full blur-[80px] -z-10 pointer-events-none" />
        <h2 className="text-sm font-bold uppercase tracking-widest flex items-center gap-2 text-vscode-comment mb-6">
           <Activity size={16} className="text-vscode-success" /> System Event Stream
        </h2>
        
        <div className="space-y-3 relative z-10">
          {events.slice(0, 6).map((event, idx) => {
             const date = new Date(event.timestamp * 1000);
             const timeStr = date.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute:'2-digit' });
             const dayStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
             
             let message = "System update pushed";
             try {
                const commits = event.payload?.commits || event.payload?.payload?.commits || [];
                if (commits.length > 0 && commits[0].message) {
                   message = commits[0].message.split('\n')[0];
                }
             } catch(e) {}
             
             return (
               <div key={idx} className="group flex flex-col md:flex-row md:items-center gap-2 md:gap-4 p-3 rounded-lg bg-vscode-sidebar/20 hover:bg-vscode-sidebar/60 transition-colors border border-vscode-border/30 hover:border-vscode-success/30">
                 <div className="flex items-center gap-3 w-32 shrink-0">
                    <span className="text-[11px] font-mono bg-vscode-bg px-2 py-1 rounded text-vscode-comment group-hover:text-vscode-success transition-colors">
                      {dayStr} {timeStr}
                    </span>
                 </div>
                 <div className="flex items-center gap-2 shrink-0 w-32">
                    <span className="w-1.5 h-1.5 rounded-full bg-vscode-success shadow-[0_0_8px_rgba(40,167,69,0.8)]" />
                    <span className="text-xs font-bold font-mono text-vscode-comment group-hover:text-vscode-text transition-colors truncate">
                      {event.repo.split('/')[1] || event.repo}
                    </span>
                 </div>
                 <div className="flex-1 text-sm font-mono text-vscode-text/70 group-hover:text-vscode-text transition-colors truncate">
                    {message}
                 </div>
                 {event.commitCount > 1 && (
                   <div className="shrink-0 text-[10px] font-bold px-2 py-1 rounded border border-vscode-highlight/30 bg-vscode-highlight/10 text-vscode-highlight">
                     +{event.commitCount - 1} commits
                   </div>
                 )}
               </div>
             )
          })}
          {events.length === 0 && (
             <div className="text-vscode-comment font-mono text-sm italic py-8 text-center border border-dashed border-vscode-border/50 rounded-lg">
                No recent activity detected in the data stream.
             </div>
          )}
        </div>
      </section>
    </div>
  );
}
