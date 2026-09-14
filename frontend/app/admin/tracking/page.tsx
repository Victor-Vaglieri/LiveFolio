import { db } from '@/lib/db';
import { Table, BarChart2, ShieldCheck, Settings, Target } from 'lucide-react';
import StatusManager from '@/components/StatusManager';
import StatsChart from '@/components/StatsChart';
import AdvancedStats from '@/components/AdvancedStats';
import { getAllSettings, initSettingsTable } from '@/lib/settings';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

async function getVisits() {
  const res = await db.query('SELECT * FROM visits ORDER BY created_at DESC LIMIT 100');
  return res.rows;
}

async function getStats() {
  const res = await db.query('SELECT source, COUNT(*) as count FROM visits GROUP BY source ORDER BY count DESC');
  return res.rows;
}

async function getAdvancedStats() {
  const [topPaths, topLocations, totalRes, uniqueRes, uaRes] = await Promise.all([
    db.query('SELECT path, COUNT(*) as count FROM visits GROUP BY path ORDER BY count DESC LIMIT 5'),
    db.query('SELECT country, state, COUNT(*) as count FROM visits WHERE country != \'Unknown\' GROUP BY country, state ORDER BY count DESC LIMIT 5'),
    db.query('SELECT COUNT(*) as count FROM visits'),
    db.query('SELECT COUNT(DISTINCT ip) as count FROM visits'),
    db.query('SELECT user_agent FROM visits')
  ]);

  const totalVisits = totalRes.rows[0]?.count || 0;
  const uniqueVisitors = uniqueRes.rows[0]?.count || 0;

  const browsers: Record<string, number> = { Chrome: 0, Firefox: 0, Safari: 0, Edge: 0, Other: 0 };
  const os: Record<string, number> = { Windows: 0, macOS: 0, Linux: 0, iOS: 0, Android: 0, Other: 0 };
  const devices: Record<string, number> = { Desktop: 0, Mobile: 0 };

  uaRes.rows.forEach(r => {
    const ua = r.user_agent || '';
    if (ua.includes('Edg/')) browsers.Edge++;
    else if (ua.includes('Chrome/')) browsers.Chrome++;
    else if (ua.includes('Firefox/')) browsers.Firefox++;
    else if (ua.includes('Safari/') && !ua.includes('Chrome/')) browsers.Safari++;
    else browsers.Other++;

    if (ua.includes('Windows')) os.Windows++;
    else if (ua.includes('Mac OS X') && !ua.includes('iPhone') && !ua.includes('iPad')) os.macOS++;
    else if (ua.includes('Linux') && !ua.includes('Android')) os.Linux++;
    else if (ua.includes('iPhone') || ua.includes('iPad')) os.iOS++;
    else if (ua.includes('Android')) os.Android++;
    else os.Other++;

    if (ua.includes('Mobi') || ua.includes('Android') || ua.includes('iPhone') || ua.includes('iPad')) devices.Mobile++;
    else devices.Desktop++;
  });

  return {
    topPaths: topPaths.rows,
    topLocations: topLocations.rows,
    totalVisits,
    uniqueVisitors,
    browsers,
    os,
    devices
  };
}

export default async function AdminTracking({
  searchParams,
}: {
  searchParams: { secret?: string };
}) {
  const secret = process.env.ADMIN_SECRET;
  
  if (!secret || searchParams.secret !== secret) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center space-y-4">
          <ShieldCheck className="w-12 h-12 mx-auto text-red-500" />
          <h1 className="text-2xl font-bold text-red-500">Access Denied</h1>
          <p className="text-muted-foreground">Invalid secret provided.</p>
        </div>
      </div>
    );
  }

  try {
    await initSettingsTable();
    const [visits, stats, advancedStats, settings] = await Promise.all([
      getVisits(),
      getStats(),
      getAdvancedStats(),
      getAllSettings(),
    ]);

    return (
      <main className="min-h-screen p-8 max-w-6xl mx-auto space-y-12 bg-vscode-bg text-vscode-text">
        <header className="border-b border-vscode-border pb-8 flex justify-between items-end">
          <div>
            <h1 className="text-4xl font-bold tracking-tight text-vscode-highlight">Admin Dashboard</h1>
            <p className="text-vscode-comment mt-2">Visitor insights and system settings</p>
          </div>
          <Link 
            href={`/admin/cv?secret=${secret}`}
            className="flex items-center gap-2 bg-vscode-highlight text-black px-4 py-2 rounded-lg font-bold hover:opacity-90 transition-opacity"
          >
            <Target size={20} />
            Gerenciar CV ATS
          </Link>
        </header>

        {/* System Settings */}
        <section className="space-y-4">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Settings className="w-5 h-5 text-vscode-highlight" /> System Settings
          </h2>
          <StatusManager 
            initialStatus={settings.hire_status || 'available'} 
            initialCompany={settings.company_name || ''} 
            initialBio={settings.bio || ''}
            initialRole={settings.role || ''}
            initialProjects={settings.featured_projects || ''}
            secret={secret} 
          />
        </section>

        {/* Advanced Stats */}
        <section className="space-y-4 pt-4">
          <AdvancedStats {...advancedStats} />
        </section>

        {/* Summary Stats */}
        <section className="space-y-4">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <BarChart2 className="w-5 h-5 text-vscode-highlight" /> Traffic Sources
          </h2>
          <StatsChart stats={stats} />
        </section>

        {/* Visits Table */}
        <section className="space-y-4">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Table className="w-5 h-5 text-vscode-highlight" /> Detailed Logs
          </h2>
          <div className="border border-vscode-border rounded-lg overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="bg-vscode-sidebar/40 text-vscode-comment uppercase text-xs font-medium border-b border-vscode-border">
                <tr>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">IP</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Path</th>
                  <th className="px-4 py-3">User Agent</th>
                  <th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vscode-border">
                {visits.map((visit) => (
                  <tr key={visit.id} className="hover:bg-vscode-sidebar/30 transition-colors">
                    <td className="px-4 py-3 font-medium text-vscode-string">{visit.source}</td>
                    <td className="px-4 py-3 font-mono text-xs">{visit.ip}</td>
                    <td className="px-4 py-3 truncate max-w-[150px]">{visit.country ? `${visit.state}, ${visit.country}` : 'Unknown'}</td>
                    <td className="px-4 py-3 font-mono text-xs bg-vscode-sidebar/20 rounded px-2">{visit.path}</td>
                    <td className="px-4 py-3 truncate max-w-xs text-vscode-comment">{visit.user_agent}</td>
                    <td className="px-4 py-3 text-vscode-comment text-xs">
                      {new Date(visit.created_at).toLocaleString('pt-BR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    );
  } catch (error) {
    console.error('[ADMIN ERROR]', error);
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-vscode-bg text-vscode-text p-4">
        <ShieldCheck className="w-16 h-16 text-red-500 mb-4" />
        <h1 className="text-2xl font-bold mb-2">Database Error</h1>
        <p className="text-vscode-comment text-center max-w-md">
          Could not connect to the database. Please check your environment variables (DB_HOST, DB_USER, etc.) and ensure the database is running.
        </p>
        <pre className="mt-4 p-4 bg-black/30 rounded text-xs font-mono text-red-400 max-w-full overflow-auto">
          {error instanceof Error ? error.message : 'Unknown error'}
        </pre>
      </div>
    );
  }

}
