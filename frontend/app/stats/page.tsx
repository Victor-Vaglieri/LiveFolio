import { BarChart3, Activity, Calendar } from "lucide-react";

export const dynamic = "force-dynamic";

interface EventItem {
  repo: string;
  author: string;
  payload: any;
  commitCount: number;
  timestamp: number;
}

async function getUnifiedData() {
  try {
    const { db } = await import("@/lib/db");
    const res = await db.query(`
      SELECT repo, author, payload, created_at
      FROM github_events
      ORDER BY COALESCE(payload->>'created_at', payload->'head_commit'->>'timestamp', created_at::text) DESC
      LIMIT 100
    `);

    const events: EventItem[] = res.rows.map((row) => {
      const payload = row.payload || {};
      const eventTime =
        payload.created_at ||
        (payload.head_commit && payload.head_commit.timestamp) ||
        row.created_at;

      let commitCount = 1;
      try {
        const commits = payload.commits || (payload.payload && payload.payload.commits) || [];
        if (Array.isArray(commits) && commits.length > 0) {
          commitCount = commits.length;
        }
      } catch {
        // Ignore malformed commits array
      }

      return {
        repo: row.repo,
        author: row.author,
        payload,
        commitCount,
        timestamp: new Date(eventTime).getTime() / 1000,
      };
    });

    const repoStats: Record<string, number> = {};
    const dailyStats: Record<string, number> = {};

    const now = new Date();
    const last7Days = new Array(7).fill(0).map((_, i) => {
      const d = new Date(now);
      d.setUTCDate(now.getUTCDate() - (6 - i));
      return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
    });

    const dateToDay: Record<string, string> = {};
    const daysArr = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    last7Days.forEach((dateStr) => {
      const parts = dateStr.split("-");
      const d = new Date(Date.UTC(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10)));
      dateToDay[dateStr] = daysArr[d.getUTCDay()];
      dailyStats[dateToDay[dateStr]] = 0;
    });

    events.forEach((event) => {
      if (event.repo) {
        repoStats[event.repo] = (repoStats[event.repo] || 0) + event.commitCount;
      }

      const eventDate = new Date(event.timestamp * 1000);
      const dateKey = `${eventDate.getUTCFullYear()}-${eventDate.getUTCMonth() + 1}-${eventDate.getUTCDate()}`;

      if (dateToDay[dateKey]) {
        const dayName = dateToDay[dateKey];
        dailyStats[dayName] = (dailyStats[dayName] || 0) + event.commitCount;
      }
    });

    const orderedDailyStats = last7Days.map((dateStr) => ({
      day: dateToDay[dateStr],
      count: dailyStats[dateToDay[dateStr]] || 0,
    }));

    const sortedRepoStats = Object.entries(repoStats).sort((a, b) => b[1] - a[1]);
    const totalCommits = events.reduce((acc, e) => acc + e.commitCount, 0);

    return { repoStats: sortedRepoStats, orderedDailyStats, total: totalCommits, events };
  } catch (e) {
    console.error("Stats UnifiedData Error:", e);
    return { repoStats: [], orderedDailyStats: [], total: 0, events: [] as EventItem[] };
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
  const { repoStats, orderedDailyStats, total, events } = await getUnifiedData();
  const topRepos = repoStats.slice(0, 8);
  const maxRepoCount = Math.max(...topRepos.map(([, count]) => count), 1);
  const totalLast7Days = orderedDailyStats.reduce((acc, d) => acc + d.count, 0);
  const maxDaily = Math.max(...orderedDailyStats.map((d) => d.count), 1);
  const latestEventDate =
    events.length > 0 && !Number.isNaN(events[0].timestamp)
      ? new Date(events[0].timestamp * 1000).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : null;

  return (
    <div className="max-w-6xl page-container animate-fade-up">
      <header className="space-y-2 border-b border-vscode-border pb-6">
        <div className="flex items-center gap-2 text-vscode-comment font-mono text-xs">
          <Activity size={14} aria-hidden="true" />
          <span>{"// stats.json — GitHub Event Telemetry"}</span>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-vscode-text">
              Activity &amp; Workload Analytics
            </h1>
            <p className="text-sm text-vscode-comment mt-1">
              Commit distribution and recent push stream based on the latest 100 ingested webhook events.
            </p>
          </div>
          {total > 0 && (
            <div className="text-xs font-mono tabular-nums text-vscode-comment shrink-0">
              Total sampled: <span className="text-vscode-highlight font-semibold">{total}</span>{" "}
              {total === 1 ? "commit" : "commits"}
            </div>
          )}
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Workload Distribution */}
        <section className="p-6 border border-vscode-border rounded-lg bg-vscode-sidebar/80 space-y-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2 text-vscode-comment">
            <BarChart3 size={14} className="text-vscode-highlight" aria-hidden="true" />
            Workload Distribution
          </h2>

          {topRepos.length > 0 ? (
            <div className="space-y-4">
              {topRepos.map(([name, count], idx) => {
                const sharePercent = total > 0 ? Math.round((count / total) * 100) : 0;
                const barWidth = (count / maxRepoCount) * 100;

                return (
                  <div key={name} className="space-y-1.5">
                    <div className="flex justify-between items-baseline gap-3 text-sm font-mono tabular-nums">
                      <span className="text-vscode-text truncate">{name}</span>
                      <span className="shrink-0 text-xs sm:text-sm">
                        <span className="font-semibold text-vscode-highlight">
                          {count} {count === 1 ? "commit" : "commits"}
                        </span>
                        <span className="text-vscode-comment ml-2">({sharePercent}%)</span>
                      </span>
                    </div>
                    <div className="h-2 bg-vscode-bg border border-vscode-border/60 rounded-full overflow-hidden">
                      <div
                        className={`bg-vscode-highlight h-full rounded-full animate-bar-grow ${
                          STAGGER_CLASSES[idx] || ""
                        }`}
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

        {/* 7-Day Activity Pattern */}
        <section className="p-6 border border-vscode-border rounded-lg bg-vscode-sidebar/80 space-y-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2 text-vscode-comment">
            <Calendar size={14} className="text-vscode-success" aria-hidden="true" />
            7-Day Activity Pattern
          </h2>

          {totalLast7Days > 0 ? (
            <div className="space-y-4">
              {orderedDailyStats.map((stat, idx) => (
                <div key={stat.day} className="space-y-1.5">
                  <div className="flex justify-between items-baseline text-sm font-mono tabular-nums">
                    <span className="text-vscode-comment">{stat.day}</span>
                    <span className="font-semibold text-vscode-success">
                      {stat.count}{" "}
                      <span className="text-vscode-comment font-normal text-xs">
                        {stat.count === 1 ? "commit" : "commits"}
                      </span>
                    </span>
                  </div>
                  <div className="h-2 bg-vscode-bg border border-vscode-border/60 rounded-full overflow-hidden">
                    <div
                      className={`bg-vscode-success h-full rounded-full animate-bar-grow ${
                        STAGGER_CLASSES[idx] || ""
                      }`}
                      style={{ width: `${(stat.count / maxDaily) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-10 px-6 text-center border border-dashed border-vscode-border rounded-lg bg-vscode-bg/50 space-y-2">
              <p className="text-sm font-medium text-vscode-text">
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
      </div>

      {/* System Event Stream */}
      <section className="p-6 border border-vscode-border rounded-lg bg-vscode-sidebar/80 space-y-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2 text-vscode-comment">
          <Activity size={14} className="text-vscode-success" aria-hidden="true" />
          System Event Stream
        </h2>

        {events.length > 0 ? (
          <div className="space-y-2.5">
            {events.slice(0, 6).map((event, idx) => {
              const date = new Date(event.timestamp * 1000);
              const timeStr = date.toLocaleTimeString("en-US", {
                hour12: false,
                hour: "2-digit",
                minute: "2-digit",
              });
              const dayStr = date.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              });

              let message = "System update pushed";
              try {
                const commits = event.payload?.commits || event.payload?.payload?.commits || [];
                if (commits.length > 0 && commits[0].message) {
                  message = commits[0].message.split("\n")[0];
                }
              } catch {
                // Keep fallback message
              }

              const extraCommits = event.commitCount - 1;

              return (
                <div
                  key={`${event.repo}-${event.timestamp}-${idx}`}
                  className={`flex flex-col md:flex-row md:items-center gap-2 md:gap-4 p-3.5 rounded-md bg-vscode-bg border border-vscode-border/80 hover:border-vscode-highlight/50 transition-colors duration-150 animate-fade-up ${
                    STAGGER_CLASSES[idx] || ""
                  }`}
                >
                  <span className="text-xs font-mono tabular-nums text-vscode-comment md:w-28 shrink-0">
                    {dayStr} {timeStr}
                  </span>

                  <div className="flex items-center gap-2 shrink-0 md:w-40 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full bg-vscode-success shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold font-mono text-vscode-text truncate">
                      {event.repo.split("/")[1] || event.repo}
                    </span>
                  </div>

                  <p className="flex-1 text-sm text-vscode-text/90 truncate min-w-0">
                    {message}
                  </p>

                  {extraCommits > 0 && (
                    <span className="self-start md:self-auto shrink-0 text-xs font-mono tabular-nums font-medium px-2 py-0.5 rounded-md border border-vscode-highlight/30 bg-vscode-highlight/10 text-vscode-highlight">
                      +{extraCommits} {extraCommits === 1 ? "commit" : "commits"}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-vscode-comment text-sm py-8 text-center border border-dashed border-vscode-border rounded-lg bg-vscode-bg/50">
            No recent activity detected in the event stream.
          </div>
        )}
      </section>
    </div>
  );
}
