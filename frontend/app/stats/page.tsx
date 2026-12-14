import { BarChart3, Activity, Calendar } from "lucide-react";
import SpotlightCard from "@/components/SpotlightCard";
import MotionReveal from "@/components/MotionReveal";
import {
  ANALYTICS_TIMEZONE,
  HOME_SUMMARY_SQL,
  STATS_DAILY_7D_SQL,
  STATS_RECENT_STREAM_SQL,
  STATS_REPO_SQL,
  buildLast7DaysSeries,
  extractCommitMessage,
  formatEventDate,
  formatEventDayAndTime,
  type DailySeriesPoint,
} from "@/lib/githubAnalytics";

export const dynamic = "force-dynamic";

interface StreamEventItem {
  id: number;
  repo: string;
  author: string;
  payload: Record<string, unknown>;
  commitCount: number;
  eventTs: Date | string | null;
}

interface UnifiedStatsData {
  repoStats: [string, number][];
  orderedDailyStats: DailySeriesPoint[];
  totalCommits: number;
  totalEvents: number;
  trackedRepos: number;
  latestEventDate: string | null;
  recentEvents: StreamEventItem[];
}

async function getUnifiedData(): Promise<UnifiedStatsData> {
  try {
    const { db } = await import("@/lib/db");
    const [repoRes, dailyRes, recentRes, summaryRes] = await Promise.all([
      db.query(STATS_REPO_SQL),
      db.query(STATS_DAILY_7D_SQL),
      db.query(STATS_RECENT_STREAM_SQL),
      db.query(HOME_SUMMARY_SQL),
    ]);

    const summaryRow = summaryRes.rows[0];
    const totalEvents = Number(summaryRow?.total_events || 0);
    const totalCommits = Number(summaryRow?.total_commits || 0);
    const trackedRepos = Number(summaryRow?.tracked_repos || 0);
    const latestEventDate = formatEventDate(summaryRow?.last_event_at, ANALYTICS_TIMEZONE);

    const repoStats: [string, number][] = repoRes.rows
      .filter((row) => Boolean(row.repo))
      .map((row) => [String(row.repo), Number(row.commit_count || 0)]);

    const dailyCountsByDateKey: Record<string, number> = {};
    for (const row of dailyRes.rows) {
      if (row.day_key) {
        dailyCountsByDateKey[String(row.day_key)] = Number(row.commit_count || 0);
      }
    }
    const orderedDailyStats = buildLast7DaysSeries(
      dailyCountsByDateKey,
      new Date(),
      ANALYTICS_TIMEZONE
    );

    const recentEvents: StreamEventItem[] = recentRes.rows.map((row) => ({
      id: Number(row.id || 0),
      repo: String(row.repo || ""),
      author: String(row.author || ""),
      payload: (row.payload && typeof row.payload === "object" ? row.payload : {}) as Record<
        string,
        unknown
      >,
      commitCount: Number(row.commit_count || 1),
      eventTs: row.event_ts ?? null,
    }));

    return {
      repoStats,
      orderedDailyStats,
      totalCommits,
      totalEvents,
      trackedRepos: trackedRepos || repoStats.length,
      latestEventDate,
      recentEvents,
    };
  } catch (e) {
    console.error("Stats UnifiedData Error:", e);
    return {
      repoStats: [],
      orderedDailyStats: buildLast7DaysSeries({}, new Date(), ANALYTICS_TIMEZONE),
      totalCommits: 0,
      totalEvents: 0,
      trackedRepos: 0,
      latestEventDate: null,
      recentEvents: [],
    };
  }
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

export default async function StatsPage() {
  const {
    repoStats,
    orderedDailyStats,
    totalCommits,
    totalEvents,
    trackedRepos,
    latestEventDate,
    recentEvents,
  } = await getUnifiedData();
  const topRepos = repoStats.slice(0, 8);
  const maxRepoCount = Math.max(...topRepos.map(([, count]) => count), 1);
  const totalLast7Days = orderedDailyStats.reduce((acc, d) => acc + d.count, 0);
  const maxDaily = Math.max(...orderedDailyStats.map((d) => d.count), 1);

  const kpis = [
    {
      label: "Total Commits",
      value: String(totalCommits),
      dotColor: "bg-vscode-highlight",
    },
    {
      label: "Active Repositories",
      value: String(trackedRepos),
      dotColor: "bg-sky-400",
    },
    {
      label: "Last 7 Days",
      value: String(totalLast7Days),
      dotColor: "bg-vscode-success",
    },
    {
      label: "Latest Event",
      value: latestEventDate || "Awaiting",
      dotColor: "bg-amber-400",
      compact: true,
    },
  ];

  return (
    <div className="max-w-6xl page-container animate-fade-up">
      <header className="space-y-2 border-b border-vscode-border pb-6">
        <div className="flex items-center gap-2 text-vscode-comment font-mono text-xs">
          <Activity size={14} className="text-vscode-highlight" aria-hidden="true" />
          <span>{"// stats.json — GitHub Event Telemetry"}</span>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-vscode-heading">
              Activity &amp; Workload Analytics
            </h1>
            <p className="text-sm text-vscode-comment mt-1">
              Full-history commit distribution across all ingested webhook events and recent push stream.
            </p>
          </div>
          {totalEvents > 0 && (
            <div className="text-xs font-mono tabular-nums text-vscode-comment shrink-0 bg-vscode-sidebar/80 border border-vscode-border px-3 py-1 rounded-md">
              All-time window: <span className="text-vscode-heading font-semibold">{totalEvents}</span>{" "}
              {totalEvents === 1 ? "event" : "events"}
            </div>
          )}
        </div>
      </header>

      {/* Telemetry KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {kpis.map((kpi, idx) => (
          <MotionReveal key={kpi.label} delay={idx * 45}>
            <SpotlightCard className="p-4 rounded-lg h-full">
              <div className="relative z-10 flex items-center gap-2 text-xs text-vscode-comment">
                <span className={`w-1.5 h-1.5 rounded-full ${kpi.dotColor}`} aria-hidden="true" />
                <span>{kpi.label}</span>
              </div>
              <p
                className={`relative z-10 font-mono tabular-nums font-bold text-vscode-heading mt-2 truncate ${
                  kpi.compact ? "text-lg" : "text-2xl"
                }`}
              >
                {kpi.value}
              </p>
            </SpotlightCard>
          </MotionReveal>
        ))}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Workload Distribution */}
        <MotionReveal delay={40}>
          <section className="surface-card h-full p-6 rounded-lg space-y-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2 text-vscode-comment">
              <BarChart3 size={14} className="text-vscode-highlight" aria-hidden="true" />
              Workload Distribution
            </h2>

            {topRepos.length > 0 ? (
              <div className="space-y-1.5">
                {topRepos.map(([name, count], idx) => {
                  const sharePercent = totalCommits > 0 ? Math.round((count / totalCommits) * 100) : 0;
                  const barWidth = (count / maxRepoCount) * 100;
                  const isLeader = idx === 0;

                  return (
                    <div
                      key={name}
                      className="group space-y-1.5 rounded-md px-2.5 py-2 -mx-2.5 hover:bg-vscode-surface2/55 transition-colors duration-150"
                    >
                      <div className="flex justify-between items-baseline gap-3 text-sm font-mono tabular-nums">
                        <span className="text-vscode-text group-hover:text-vscode-heading transition-colors truncate">
                          {name}
                        </span>
                        <span className="shrink-0 text-xs sm:text-sm">
                          <span className="font-semibold text-sky-300">
                            {count} {count === 1 ? "commit" : "commits"}
                          </span>
                          <span className="text-vscode-comment ml-2">({sharePercent}%)</span>
                        </span>
                      </div>
                      <div className="h-2 bg-vscode-bg border border-vscode-border/70 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r from-vscode-highlight/70 via-vscode-highlight to-sky-400/95 animate-bar-grow ${
                            isLeader ? "shadow-[0_0_12px_rgba(56,189,248,0.42)]" : ""
                          } ${STAGGER_CLASSES[idx] || ""}`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-10 px-4 text-center border border-dashed border-vscode-border rounded-lg bg-vscode-bg/50">
                <p className="text-sm text-vscode-comment">No repository workload recorded yet.</p>
              </div>
            )}
          </section>
        </MotionReveal>

        {/* 7-Day Activity Pattern */}
        <MotionReveal delay={100}>
          <section className="surface-card h-full p-6 rounded-lg space-y-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2 text-vscode-comment">
              <Calendar size={14} className="text-vscode-success" aria-hidden="true" />
              7-Day Activity Pattern
            </h2>

            {totalLast7Days > 0 ? (
              <div className="space-y-1.5">
                {orderedDailyStats.map((stat, idx) => {
                  const isPeak = stat.count === maxDaily && stat.count > 0;
                  return (
                    <div
                      key={stat.dateKey}
                      className="group space-y-1.5 rounded-md px-2.5 py-2 -mx-2.5 hover:bg-vscode-surface2/55 transition-colors duration-150"
                    >
                      <div className="flex justify-between items-baseline text-sm font-mono tabular-nums">
                        <span className="text-vscode-comment group-hover:text-vscode-heading transition-colors">
                          {stat.day}
                        </span>
                        <span className="font-semibold text-vscode-success">
                          {stat.count}{" "}
                          <span className="text-vscode-comment font-normal text-xs">
                            {stat.count === 1 ? "commit" : "commits"}
                          </span>
                        </span>
                      </div>
                      <div className="h-2 bg-vscode-bg border border-vscode-border/70 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r from-vscode-success/65 via-vscode-success to-emerald-300/95 animate-bar-grow ${
                            isPeak ? "shadow-[0_0_12px_rgba(115,201,145,0.42)]" : ""
                          } ${STAGGER_CLASSES[idx] || ""}`}
                          style={{ width: `${(stat.count / maxDaily) * 100}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-10 px-6 text-center border border-dashed border-vscode-border rounded-lg bg-vscode-bg/50 space-y-2">
                <p className="text-sm font-medium text-vscode-heading">
                  No commits recorded in the last 7 days.
                </p>
                <p className="text-xs text-vscode-comment">
                  {latestEventDate
                    ? `Latest ingested event was recorded on ${latestEventDate}. Historical distribution remains visible on the left.`
                    : "Awaiting the first GitHub webhook event to populate daily telemetry."}
                </p>
              </div>
            )}
          </section>
        </MotionReveal>
      </div>

      {/* System Event Stream */}
      <MotionReveal delay={60}>
        <section className="surface-card p-6 rounded-lg space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2 text-vscode-comment">
              <Activity size={14} className="text-vscode-success" aria-hidden="true" />
              System Event Stream
            </h2>
            {recentEvents.length > 0 && (
              <span className="text-[11px] font-mono text-vscode-comment">
                latest {Math.min(recentEvents.length, 6)} events
              </span>
            )}
          </div>

          {recentEvents.length > 0 ? (
            <div className="space-y-2.5">
              {recentEvents.slice(0, 6).map((event, idx) => {
                const { dayStr, timeStr } = formatEventDayAndTime(event.eventTs, ANALYTICS_TIMEZONE);
                const message = extractCommitMessage(event.payload, "System update pushed");

                const extraCommits = event.commitCount - 1;

                return (
                  <MotionReveal
                    key={`${event.repo}-${event.id}-${idx}`}
                    delay={idx * 40}
                  >
                    <div className="surface-card-inset group flex flex-col md:flex-row md:items-center gap-2 md:gap-4 p-3.5 rounded-md hover:border-vscode-highlight/45 hover:bg-vscode-surface2/60 transition-colors duration-150">
                      <span className="text-xs font-mono tabular-nums text-vscode-comment md:w-28 shrink-0">
                        {dayStr} {timeStr}
                      </span>

                      <div className="flex items-center gap-2 shrink-0 md:w-44 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full bg-vscode-success shrink-0"
                          aria-hidden="true"
                        />
                        <span className="text-xs font-semibold font-mono text-vscode-heading truncate">
                          {event.repo.split("/")[1] || event.repo}
                        </span>
                      </div>

                      <p className="flex-1 text-sm text-vscode-text/95 truncate min-w-0">
                        {message}
                      </p>

                      {extraCommits > 0 && (
                        <span className="self-start md:self-auto shrink-0 text-xs font-mono tabular-nums font-medium px-2 py-0.5 rounded-md border border-vscode-highlight/35 bg-vscode-highlight/10 text-sky-300">
                          +{extraCommits} {extraCommits === 1 ? "commit" : "commits"}
                        </span>
                      )}
                    </div>
                  </MotionReveal>
                );
              })}
            </div>
          ) : (
            <div className="text-vscode-comment text-sm py-8 text-center border border-dashed border-vscode-border rounded-lg bg-vscode-bg/50">
              No recent activity detected in the event stream.
            </div>
          )}
        </section>
      </MotionReveal>
    </div>
  );
}
