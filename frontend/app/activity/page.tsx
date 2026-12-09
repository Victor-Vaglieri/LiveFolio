import { db } from "@/lib/db";
import { trackVisit } from "@/lib/tracking";
import { Terminal, FolderGit2, Cpu } from "lucide-react";
import { getRepoStack } from "@/lib/stacks";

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

  let renderedItemCounter = 0;

  return (
    <div className="max-w-5xl page-container animate-fade-up">
      <header className="space-y-2 border-b border-vscode-border pb-6">
        <div className="flex items-center gap-2 text-vscode-comment font-mono text-xs">
          <Terminal size={14} aria-hidden="true" />
          <span>{"// activity.log — Real-time Telemetry"}</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-vscode-text">Activity Log</h1>
        <p className="text-xs font-mono text-vscode-comment">
          <span className="text-vscode-highlight">user:</span> {GITHUB_USERNAME.toLowerCase()}
          <span className="mx-2 text-vscode-border">|</span>
          <span className="text-vscode-highlight">source:</span> github_webhooks
          <span className="mx-2 text-vscode-border">|</span>
          <span className="text-vscode-highlight">records:</span>{" "}
          <span className="tabular-nums">{sortedEvents.length}</span>
        </p>
      </header>

      <div className="space-y-10">
        {repoEntries.length === 0 && (
          <div className="py-12 px-6 text-center border border-dashed border-vscode-border rounded-lg bg-vscode-sidebar/40">
            <p className="text-vscode-comment text-sm">
              No persistent activity logs detected yet.
            </p>
          </div>
        )}

        {repoEntries.map(({ repo, repoEvents, stack }) => (
          <section key={repo} className="space-y-4">
            <div className="bg-vscode-sidebar p-4 rounded-lg border border-vscode-border space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 text-vscode-highlight min-w-0">
                  <FolderGit2 size={18} className="shrink-0" aria-hidden="true" />
                  <h2 className="text-base sm:text-lg font-semibold font-mono truncate">{repo}</h2>
                </div>
                <span className="text-xs font-mono tabular-nums font-medium bg-vscode-highlight/15 text-vscode-highlight border border-vscode-highlight/30 px-2.5 py-0.5 rounded-md shrink-0">
                  {repoEvents.length} {repoEvents.length === 1 ? "event" : "events"}
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <Cpu size={13} className="text-vscode-comment shrink-0" aria-hidden="true" />
                <span className="text-xs font-mono text-vscode-comment uppercase font-medium">
                  Stack:
                </span>
                {stack.length > 0 ? (
                  stack.slice(0, 6).map((tech) => (
                    <span
                      key={tech}
                      className="text-xs font-mono px-2 py-0.5 border border-vscode-border rounded-md bg-vscode-bg text-vscode-text"
                    >
                      {tech}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-vscode-comment italic">Stack unavailable</span>
                )}
              </div>
            </div>

            <div className="relative pl-5 sm:pl-6 space-y-2.5 border-l-2 border-vscode-border ml-2.5">
              {repoEvents.slice(0, 10).map((event, i) => {
                const staggerClass =
                  renderedItemCounter < STAGGER_CLASSES.length
                    ? `animate-fade-up ${STAGGER_CLASSES[renderedItemCounter]}`
                    : "";
                renderedItemCounter += 1;

                return (
                  <article
                    key={`${repo}-${event.timestamp}-${i}`}
                    className={`group relative p-3.5 rounded-lg bg-vscode-sidebar/40 hover:bg-vscode-sidebar border border-vscode-border/60 hover:border-vscode-border transition-colors duration-150 ${staggerClass}`}
                  >
                    <span
                      className="absolute -left-[27px] sm:-left-[31px] top-4 w-3 h-3 rounded-full border-2 border-vscode-bg bg-vscode-comment group-hover:bg-vscode-success transition-colors duration-150"
                      aria-hidden="true"
                    />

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
                        <span className="text-vscode-highlight bg-vscode-highlight/10 px-2 py-0.5 rounded-md border border-vscode-highlight/30">
                          {event.branch.replace("refs/heads/", "")}
                        </span>
                      </div>

                      <p className="text-sm text-vscode-text leading-relaxed pl-3 border-l-2 border-vscode-border break-words whitespace-pre-line">
                        {event.message}
                      </p>
                    </div>
                  </article>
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
