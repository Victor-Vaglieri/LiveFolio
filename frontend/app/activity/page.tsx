import { db } from "@/lib/db";
import { trackVisit } from "@/lib/tracking";
import { Terminal, FolderGit2, Cpu } from "lucide-react";
import { getRepoStack } from "@/lib/stacks";
import MotionReveal from "@/components/MotionReveal";

export const dynamic = "force-dynamic";

const GITHUB_USERNAME = process.env.GITHUB_USERNAME || "Victor-Vaglieri";

interface ActivityEvent {
  repo: string;
  author: string;
  branch: string;
  message: string;
  timestamp: number;
}

async function getRepoLanguages(repoFullName: string): Promise<string[]> {
  try {
    const localStack = getRepoStack(repoFullName);
    if (localStack.length > 0) return localStack;

    const token = process.env.GITHUB_TOKEN;
    const headers: HeadersInit = {
      "User-Agent": "LiveFolio-App",
    };

    if (token) {
      headers["Authorization"] = `token ${token}`;
    }

    const res = await fetch(`https://api.github.com/repos/${repoFullName}/languages`, {
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(2000),
      headers,
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Object.keys(data);
  } catch {
    return [];
  }
}

async function getLatestEvents(): Promise<ActivityEvent[]> {
  try {
    const res = await db.query(`
      SELECT repo, author, branch, payload, created_at as db_timestamp
      FROM github_events
      ORDER BY COALESCE(payload->>'created_at', payload->'head_commit'->>'timestamp', created_at::text) DESC
      LIMIT 100
    `);

    return res.rows.map((row) => {
      const p = row.payload;

      const message =
        p?.head_commit?.message ||
        p?.payload?.commits?.[0]?.message ||
        p?.commits?.[0]?.message ||
        p?.message ||
        (p?.payload?.head ? `Push: ${p.payload.head.substring(0, 7)}` : null) ||
        (p?.head ? `Push: ${p.head.substring(0, 7)}` : null) ||
        "Initial commit or system event";

      const rawDate =
        p?.created_at ||
        (p?.head_commit && p.head_commit.timestamp) ||
        p?.pushed_at ||
        row.db_timestamp;

      const timestamp = new Date(rawDate).getTime() / 1000;

      return {
        repo: row.repo,
        author: row.author,
        branch: row.branch || "main",
        message,
        timestamp,
      };
    });
  } catch (e) {
    console.error("[ERROR] Failed to fetch events from PostgreSQL:", e);
    return [];
  }
}

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: { ref?: string; source?: string };
}) {
  const source = searchParams.ref || searchParams.source || null;
  await trackVisit(source, "/activity");

  const allEvents = await getLatestEvents();
  const sortedEvents = allEvents.sort((a, b) => b.timestamp - a.timestamp);

  const groupedEvents = sortedEvents.reduce<Record<string, ActivityEvent[]>>((acc, event) => {
    if (!acc[event.repo]) acc[event.repo] = [];
    acc[event.repo].push(event);
    return acc;
  }, {});

  const repoEntries = await Promise.all(
    Object.entries(groupedEvents).map(async ([repo, repoEvents]) => {
      const stack = await getRepoLanguages(repo);
      return { repo, repoEvents, stack };
    })
  );

  return (
    <div className="max-w-5xl page-container animate-fade-up">
      <header className="space-y-2 border-b border-vscode-border pb-6">
        <div className="flex items-center gap-2 text-vscode-comment font-mono text-xs">
          <Terminal size={14} className="text-vscode-highlight" aria-hidden="true" />
          <span>{"// activity.log — Real-time Telemetry"}</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-vscode-heading">Activity Log</h1>
        <p className="text-xs font-mono text-vscode-comment">
          <span className="text-sky-300">user:</span> {GITHUB_USERNAME.toLowerCase()}
          <span className="mx-2 text-vscode-border">|</span>
          <span className="text-sky-300">source:</span> github_webhooks
          <span className="mx-2 text-vscode-border">|</span>
          <span className="text-sky-300">records:</span>{" "}
          <span className="tabular-nums text-vscode-heading font-semibold">
            {sortedEvents.length}
          </span>
        </p>
      </header>

      <div className="space-y-10">
        {repoEntries.length === 0 && (
          <div className="surface-card py-12 px-6 text-center border-dashed rounded-lg">
            <p className="text-vscode-comment text-sm">
              No persistent activity logs detected yet.
            </p>
          </div>
        )}

        {repoEntries.map(({ repo, repoEvents, stack }, repoIdx) => (
          <section key={repo} className="space-y-4">
            <MotionReveal delay={Math.min(repoIdx, 4) * 50}>
              <div className="surface-card relative overflow-hidden p-4 sm:p-5 rounded-lg space-y-3">
                <span
                  className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-vscode-highlight via-sky-400/60 to-transparent"
                  aria-hidden="true"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-vscode-highlight/15 border border-vscode-highlight/35 text-vscode-highlight shrink-0">
                      <FolderGit2 size={15} aria-hidden="true" />
                    </span>
                    <h2 className="text-base sm:text-lg font-semibold font-mono text-vscode-heading truncate">
                      {repo}
                    </h2>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-medium bg-vscode-highlight/15 text-sky-300 border border-vscode-highlight/35 px-2.5 py-0.5 rounded-md shrink-0">
                    {repoEvents.length} {repoEvents.length === 1 ? "event" : "events"}
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Cpu size={13} className="text-vscode-highlight shrink-0" aria-hidden="true" />
                  <span className="text-xs font-mono text-vscode-comment uppercase font-medium">
                    Stack:
                  </span>
                  {stack.length > 0 ? (
                    stack.slice(0, 6).map((tech) => (
                      <span
                        key={tech}
                        className="text-xs font-mono px-2.5 py-0.5 border border-vscode-highlight/30 rounded-md bg-vscode-highlight/[0.08] text-sky-200"
                      >
                        {tech}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-vscode-comment italic">Stack unavailable</span>
                  )}
                </div>
              </div>
            </MotionReveal>

            <div className="relative pl-6 sm:pl-7 space-y-3 ml-2">
              {/* Vertical timeline line with top-to-bottom opacity gradient */}
              <span
                className="pointer-events-none absolute left-0 top-2 bottom-2 w-[2px] rounded-full bg-gradient-to-b from-vscode-success/80 via-vscode-border to-transparent"
                aria-hidden="true"
              />

              {repoEvents.slice(0, 10).map((event, i) => {
                const isLatestGlobal = repoIdx === 0 && i === 0;
                const isLatestInRepo = i === 0;

                return (
                  <MotionReveal
                    key={`${repo}-${event.timestamp}-${i}`}
                    as="article"
                    delay={Math.min(i, 6) * 45}
                    className="surface-card group relative p-4 rounded-lg hover:bg-vscode-surface2/65 hover:border-vscode-highlight/45 transition-colors duration-150"
                  >
                    {/* Timeline Node */}
                    <span
                      className="absolute -left-[29px] sm:-left-[33px] top-4 flex items-center justify-center w-3 h-3"
                      aria-hidden="true"
                    >
                      {isLatestGlobal && (
                        <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-vscode-success opacity-75" />
                      )}
                      <span
                        className={`relative inline-flex w-3 h-3 rounded-full border-2 border-vscode-bg transition-colors duration-150 ${
                          isLatestGlobal
                            ? "bg-vscode-success shadow-[0_0_8px_rgba(115,201,145,0.65)]"
                            : isLatestInRepo
                            ? "bg-vscode-highlight group-hover:bg-vscode-success"
                            : "bg-vscode-comment group-hover:bg-vscode-success"
                        }`}
                      />
                    </span>

                    <div className="flex flex-col gap-2 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap font-mono text-xs tabular-nums">
                        <time className="text-vscode-success font-medium">
                          [
                          {new Date(event.timestamp * 1000).toLocaleString("en-US", {
                            month: "short",
                            day: "2-digit",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: false,
                          })}
                          ]
                        </time>
                        <span className="text-vscode-string font-medium">@{event.author}</span>
                        <span className="text-vscode-comment">pushed to</span>
                        <span className="text-sky-300 bg-vscode-highlight/15 px-2 py-0.5 rounded-md border border-vscode-highlight/35">
                          {event.branch.replace("refs/heads/", "")}
                        </span>
                      </div>

                      <p className="text-sm text-vscode-heading/95 leading-relaxed pl-3 border-l-2 border-vscode-border group-hover:border-vscode-highlight/50 transition-colors break-words whitespace-pre-line">
                        {event.message}
                      </p>
                    </div>
                  </MotionReveal>
                );
              })}

              {repoEvents.length > 10 && (
                <p className="text-xs font-mono text-vscode-comment pl-2 pt-1">
                  ...and {repoEvents.length - 10} earlier{" "}
                  {repoEvents.length - 10 === 1 ? "event" : "events"} omitted.
                </p>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
