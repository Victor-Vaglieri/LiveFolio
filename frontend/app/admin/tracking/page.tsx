import { db } from "@/lib/db";
import { Table, BarChart2, ShieldCheck, Settings, Target } from "lucide-react";
import StatusManager from "@/components/StatusManager";
import StatsChart from "@/components/StatsChart";
import AdvancedStats from "@/components/AdvancedStats";
import { getAllSettings, initSettingsTable } from "@/lib/settings";
import Link from "next/link";

export const dynamic = "force-dynamic";

async function getVisits() {
  const res = await db.query("SELECT * FROM visits ORDER BY created_at DESC LIMIT 100");
  return res.rows;
}

async function getStats() {
  const res = await db.query(
    "SELECT source, COUNT(*) as count FROM visits GROUP BY source ORDER BY count DESC"
  );
  return res.rows;
}

async function getAdvancedStats() {
  const [topPaths, topLocations, totalRes, uniqueRes, uaRes] = await Promise.all([
    db.query("SELECT path, COUNT(*) as count FROM visits GROUP BY path ORDER BY count DESC LIMIT 5"),
    db.query(
      "SELECT country, state, COUNT(*) as count FROM visits WHERE country != 'Unknown' GROUP BY country, state ORDER BY count DESC LIMIT 5"
    ),
    db.query("SELECT COUNT(*) as count FROM visits"),
    db.query("SELECT COUNT(DISTINCT ip) as count FROM visits"),
    db.query("SELECT user_agent FROM visits"),
  ]);

  const totalVisits = totalRes.rows[0]?.count || 0;
  const uniqueVisitors = uniqueRes.rows[0]?.count || 0;

  const browsers: Record<string, number> = {
    Chrome: 0,
    Firefox: 0,
    Safari: 0,
    Edge: 0,
    Outros: 0,
  };
  const os: Record<string, number> = {
    Windows: 0,
    macOS: 0,
    Linux: 0,
    iOS: 0,
    Android: 0,
    Outros: 0,
  };
  const devices: Record<string, number> = { Desktop: 0, Mobile: 0 };

  uaRes.rows.forEach((r) => {
    const ua = r.user_agent || "";
    if (ua.includes("Edg/")) browsers.Edge++;
    else if (ua.includes("Chrome/")) browsers.Chrome++;
    else if (ua.includes("Firefox/")) browsers.Firefox++;
    else if (ua.includes("Safari/") && !ua.includes("Chrome/")) browsers.Safari++;
    else browsers.Outros++;

    if (ua.includes("Windows")) os.Windows++;
    else if (ua.includes("Mac OS X") && !ua.includes("iPhone") && !ua.includes("iPad")) os.macOS++;
    else if (ua.includes("Linux") && !ua.includes("Android")) os.Linux++;
    else if (ua.includes("iPhone") || ua.includes("iPad")) os.iOS++;
    else if (ua.includes("Android")) os.Android++;
    else os.Outros++;

    if (
      ua.includes("Mobi") ||
      ua.includes("Android") ||
      ua.includes("iPhone") ||
      ua.includes("iPad")
    ) {
      devices.Mobile++;
    } else {
      devices.Desktop++;
    }
  });

  return {
    topPaths: topPaths.rows,
    topLocations: topLocations.rows,
    totalVisits,
    uniqueVisitors,
    browsers,
    os,
    devices,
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
      <div lang="pt-BR" className="flex items-center justify-center py-24 px-4">
        <div className="text-center space-y-3 max-w-md">
          <ShieldCheck className="w-12 h-12 mx-auto text-red-400" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-red-400">Acesso Negado</h1>
          <p className="text-sm text-vscode-comment">Chave de acesso inválida ou não informada.</p>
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
      <div lang="pt-BR" className="max-w-6xl mx-auto py-4 sm:py-6 space-y-10 animate-fade-up">
        <header className="border-b border-vscode-border pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-vscode-comment">{"// admin/tracking"}</p>
            <h1 className="text-3xl font-bold tracking-tight text-vscode-text mt-1">
              Painel Administrativo
            </h1>
            <p className="text-sm text-vscode-comment mt-1">
              Métricas de visitantes e configurações do portfólio.
            </p>
          </div>
          <Link
            href={`/admin/cv?secret=${encodeURIComponent(secret)}`}
            className="inline-flex items-center justify-center gap-2 bg-vscode-highlight hover:bg-vscode-accentHover text-vscode-bg px-4 py-2 rounded-md text-sm font-semibold transition-colors duration-150 focus-ring shrink-0"
          >
            <Target size={18} aria-hidden="true" />
            <span>Gerenciar CV ATS</span>
          </Link>
        </header>

        {/* Configurações do Sistema */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold flex items-center gap-2 text-vscode-text">
            <Settings className="w-5 h-5 text-vscode-highlight" aria-hidden="true" />
            <span>Configurações do Sistema</span>
          </h2>
          <StatusManager
            initialStatus={settings.hire_status || "available"}
            initialCompany={settings.company_name || ""}
            initialBio={settings.bio || ""}
            initialRole={settings.role || ""}
            initialProjects={settings.featured_projects || ""}
            secret={secret}
          />
        </section>

        {/* Estatísticas Avançadas */}
        <section className="space-y-4">
          <AdvancedStats {...advancedStats} />
        </section>

        {/* Origens de Tráfego */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold flex items-center gap-2 text-vscode-text">
            <BarChart2 className="w-5 h-5 text-vscode-highlight" aria-hidden="true" />
            <span>Origens de Tráfego</span>
          </h2>
          <StatsChart stats={stats} />
        </section>

        {/* Tabela de Visitas */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold flex items-center gap-2 text-vscode-text">
            <Table className="w-5 h-5 text-vscode-highlight" aria-hidden="true" />
            <span>Logs Detalhados</span>
          </h2>
          <div className="border border-vscode-border rounded-lg overflow-x-auto bg-vscode-sidebar/40">
            <table className="w-full min-w-[640px] text-sm text-left">
              <thead className="bg-vscode-sidebar text-vscode-comment uppercase text-xs font-semibold border-b border-vscode-border">
                <tr>
                  <th className="px-4 py-3">Origem</th>
                  <th className="px-4 py-3">IP</th>
                  <th className="px-4 py-3">Localização</th>
                  <th className="px-4 py-3">Rota</th>
                  <th className="px-4 py-3">User Agent</th>
                  <th className="px-4 py-3">Data</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vscode-border">
                {visits.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-vscode-comment text-sm">
                      Nenhum registro de visita encontrado.
                    </td>
                  </tr>
                ) : (
                  visits.map((visit) => (
                    <tr
                      key={visit.id}
                      className="hover:bg-vscode-sidebar/70 transition-colors duration-150"
                    >
                      <td className="px-4 py-3 font-medium text-vscode-string">{visit.source}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-vscode-text">
                        {visit.ip}
                      </td>
                      <td className="px-4 py-3 truncate max-w-[160px] text-vscode-text">
                        {visit.country
                          ? visit.state
                            ? `${visit.state}, ${visit.country}`
                            : visit.country
                          : "Desconhecida"}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-block font-mono text-xs bg-vscode-bg border border-vscode-border rounded-md px-2 py-0.5 text-vscode-text">
                          {visit.path}
                        </span>
                      </td>
                      <td
                        className="px-4 py-3 truncate max-w-xs text-vscode-comment text-xs"
                        title={visit.user_agent}
                      >
                        {visit.user_agent}
                      </td>
                      <td className="px-4 py-3 text-vscode-comment font-mono tabular-nums text-xs whitespace-nowrap">
                        {new Date(visit.created_at).toLocaleString("pt-BR")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  } catch (error) {
    console.error("[ADMIN ERROR]", error);
    return (
      <div lang="pt-BR" className="flex flex-col items-center justify-center py-20 px-4">
        <ShieldCheck className="w-12 h-12 text-red-400 mb-3" aria-hidden="true" />
        <h1 className="text-2xl font-bold text-vscode-text mb-2">Erro no Banco de Dados</h1>
        <p className="text-sm text-vscode-comment text-center max-w-md">
          Não foi possível conectar ao banco de dados. Verifique as variáveis de ambiente (DB_HOST,
          DB_USER, etc.) e confirme se o serviço está ativo.
        </p>
        <pre className="mt-4 p-4 bg-vscode-sidebar border border-vscode-border rounded-lg text-xs font-mono text-red-400 max-w-full overflow-auto">
          {error instanceof Error ? error.message : "Erro desconhecido"}
        </pre>
      </div>
    );
  }
}
