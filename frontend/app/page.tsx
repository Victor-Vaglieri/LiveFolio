import {
  Code,
  Server,
  Database,
  Wrench,
  BarChart3,
  FileCheck,
  ArrowUpRight,
  Sparkles,
  Activity,
  ShieldCheck,
  Github,
  Linkedin,
  Code2,
  Workflow,
} from "lucide-react";
import { db } from "@/lib/db";
import { trackVisit } from "@/lib/tracking";
import { getAllSettings, initSettingsTable } from "@/lib/settings";

export const dynamic = "force-dynamic";

const GITHUB_USERNAME = process.env.GITHUB_USERNAME || "Victor-Vaglieri";
const GITHUB_URL = process.env.GITHUB_URL || "https://github.com/Victor-Vaglieri";
const LINKEDIN_URL = process.env.LINKEDIN_URL || "#";
const LEETCODE_URL = process.env.LEETCODE_URL || "#";

interface Certificate {
  name: string;
  school: string | null;
  link: string;
}

interface TelemetryData {
  repoStats: [string, number][];
  recentCommits: number;
  totalEvents: number;
  trackedRepos: number;
  lastEventAt: string | null;
}

async function getGitHubProfile() {
  try {
    const res = await fetch(`https://api.github.com/users/${GITHUB_USERNAME}`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) throw new Error();
    return res.json();
  } catch {
    return {
      name: "Victor Vaglieri de Oliveira",
      bio: "Software Engineer focused on Back-end Development, Data Engineering, and Applied AI.",
      avatar_url: `https://github.com/${GITHUB_USERNAME}.png`,
      login: GITHUB_USERNAME,
    };
  }
}

async function getCertificates(): Promise<Certificate[]> {
  try {
    const res = await fetch(
      `https://api.github.com/repos/${GITHUB_USERNAME}/${GITHUB_USERNAME}/contents/certificados?ref=main`,
      {
        next: { revalidate: 3600 },
      }
    );
    if (!res.ok) return [];
    const files = await res.json();
    if (!Array.isArray(files)) return [];
    return files
      .filter((file: { name?: string }) => typeof file.name === "string" && file.name.endsWith(".pdf"))
      .map((file: { name: string; html_url: string }) => {
        const nameWithoutExt = file.name.replace(/\.pdf$/i, "");
        const parts = nameWithoutExt.split(" - ");
        const course = parts[0]?.trim() || nameWithoutExt;
        const school = parts.length > 1 ? parts.slice(1).join(" - ").trim() || null : null;
        return { name: course, school, link: file.html_url };
      });
  } catch {
    return [];
  }
}

async function getSkillsFromREADME() {
  try {
    const res = await fetch(
      `https://raw.githubusercontent.com/${GITHUB_USERNAME}/${GITHUB_USERNAME}/main/README.md`,
      {
        next: { revalidate: 60 },
      }
    );
    if (!res.ok) throw new Error();
    const text = await res.text();
    const extract = (category: string) => {
      const escaped = category
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/&/g, "(?:&|&amp;)");
      const regex = new RegExp(`<h3>\\s*${escaped}\\s*<\\/h3>\\s*<div[^>]*>([\\s\\S]*?)<\\/div>`, "i");
      const match = text.match(regex);
      if (!match) return [];
      const imgRegex = /alt="([^"]+)"/g;
      const items: string[] = [];
      let m: RegExpExecArray | null;
      while ((m = imgRegex.exec(match[1])) !== null) items.push(m[1]);
      return items;
    };
    return {
      Backend: extract("Back-end & Languages"),
      AI: extract("AI & Data Engineering"),
      Databases: extract("Databases & Messaging"),
      DevOps: extract("DevOps & Infrastructure"),
      Frontend: extract("Front-end"),
      Testing: extract("Testing & Automation"),
    };
  } catch {
    return {
      Backend: [],
      AI: [],
      Databases: [],
      DevOps: [],
      Frontend: [],
      Testing: [],
    };
  }
}

async function getTelemetryData(): Promise<TelemetryData> {
  try {
    const [summaryRes, recentRes] = await Promise.all([
      db.query(`
        SELECT
          COUNT(*)::int AS total_events,
          COUNT(DISTINCT repo)::int AS tracked_repos,
          MAX(created_at) AS last_event_at
        FROM github_events
      `),
      db.query(`
        SELECT repo, payload, created_at
        FROM github_events
        ORDER BY created_at DESC
        LIMIT 100
      `),
    ]);

    const summary = summaryRes.rows[0];
    const totalEvents = Number(summary?.total_events || 0);
    const trackedRepos = Number(summary?.tracked_repos || 0);

    const repoMap: Record<string, number> = {};
    let recentCommits = 0;
    let latestTimestampMs = summary?.last_event_at
      ? new Date(summary.last_event_at).getTime()
      : 0;

    recentRes.rows.forEach((row) => {
      let commitCount = 1;
      try {
        const payload = row.payload || {};
        const commits = payload.commits || (payload.payload && payload.payload.commits) || [];
        if (Array.isArray(commits) && commits.length > 0) {
          commitCount = commits.length;
        }
        const rawDate =
          payload.created_at ||
          (payload.head_commit && payload.head_commit.timestamp) ||
          payload.pushed_at ||
          row.created_at;
        const ts = new Date(rawDate).getTime();
        if (!Number.isNaN(ts) && ts > latestTimestampMs) {
          latestTimestampMs = ts;
        }
      } catch {
        // Ignore malformed payload timestamp
      }

      if (row.repo) {
        repoMap[row.repo] = (repoMap[row.repo] || 0) + commitCount;
        recentCommits += commitCount;
      }
    });

    const sortedRepos = Object.entries(repoMap).sort((a, b) => b[1] - a[1]);

    return {
      repoStats: sortedRepos,
      recentCommits,
      totalEvents,
      trackedRepos,
      lastEventAt: latestTimestampMs > 0 ? new Date(latestTimestampMs).toISOString() : null,
    };
  } catch (e) {
    console.error("TelemetryData Error:", e);
    return {
      repoStats: [],
      recentCommits: 0,
      totalEvents: 0,
      trackedRepos: 0,
      lastEventAt: null,
    };
  }
}

function formatRelativeTime(isoDate: string | null): string {
  if (!isoDate) return "No events yet";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "Unavailable";

  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;

  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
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

export default async function HomePage({
  searchParams,
}: {
  searchParams: { ref?: string; source?: string };
}) {
  const source = searchParams.ref || searchParams.source || null;
  let settings: Record<string, string> = {};
  try {
    await trackVisit(source, "/");
    await initSettingsTable();
    settings = await getAllSettings();
  } catch {
    console.error("DB Offline");
  }

  const [ghProfile, readmeSkills, telemetry, certificates] = await Promise.all([
    getGitHubProfile(),
    getSkillsFromREADME(),
    getTelemetryData(),
    getCertificates(),
  ]);

  const hireStatus = settings.hire_status || "available";
  const companyName = settings.company_name || "";
  const bio =
    settings.bio ||
    ghProfile.bio ||
    "Software Engineer focused on Back-end Development, Data Engineering, and Applied AI.";
  const role = settings.role || "Back-end Developer | Data Engineering & AI";

  const skills = [
    {
      category: "Back-end & Languages",
      items: readmeSkills.Backend,
      icon: Server,
      iconColor: "text-vscode-success",
    },
    {
      category: "AI & Data Engineering",
      items: readmeSkills.AI,
      icon: Sparkles,
      iconColor: "text-vscode-icon-code",
    },
    {
      category: "Databases & Messaging",
      items: readmeSkills.Databases,
      icon: Database,
      iconColor: "text-vscode-highlight",
    },
    {
      category: "DevOps & Infrastructure",
      items: readmeSkills.DevOps,
      icon: Wrench,
      iconColor: "text-vscode-icon-stats",
    },
    {
      category: "Front-end",
      items: readmeSkills.Frontend,
      icon: Code,
      iconColor: "text-vscode-icon-md",
    },
    {
      category: "Testing & Automation",
      items: readmeSkills.Testing,
      icon: ShieldCheck,
      iconColor: "text-vscode-string",
    },
  ];

  const socialLinks = [
    { label: "GitHub", href: GITHUB_URL, icon: Github },
    { label: "LinkedIn", href: LINKEDIN_URL, icon: Linkedin },
    { label: "LeetCode", href: LEETCODE_URL, icon: Code2 },
  ].filter((link) => link.href && link.href !== "#");

  const topRepos = telemetry.repoStats.slice(0, 6);
  const maxRepoCommits = Math.max(...topRepos.map(([, count]) => count), 1);

  return (
    <div className="max-w-5xl page-container animate-fade-up">
      {/* Hero */}
      <section className="space-y-6">
        <div className="flex items-center gap-2 text-vscode-comment font-mono text-xs">
          <span>{"// about.md — Engineer Profile & Live Telemetry"}</span>
        </div>

        <div className="flex flex-col md:flex-row items-center md:items-start gap-6 md:gap-8 border-b border-vscode-border pb-8">
          <div className="relative w-32 h-32 md:w-40 md:h-40 rounded-full overflow-hidden border border-vscode-highlight/60 bg-vscode-sidebar shrink-0">
            <img
              src={ghProfile.avatar_url}
              alt={`${ghProfile.name || ghProfile.login} profile photo`}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="text-center md:text-left space-y-4 min-w-0 flex-1">
            <div className="space-y-2">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-vscode-text">
                {ghProfile.name || ghProfile.login}
              </h1>
              <p className="text-base sm:text-lg text-vscode-highlight font-medium">
                {role}
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5 justify-center md:justify-start items-center">
              {hireStatus === "available" && (
                <span className="inline-flex items-center gap-2 text-xs font-medium bg-vscode-success/10 text-vscode-success px-2.5 py-1 rounded-md border border-vscode-success/30">
                  <span
                    className="w-2 h-2 rounded-full bg-vscode-success animate-status-pulse"
                    aria-hidden="true"
                  />
                  Available for Hire
                </span>
              )}
              {hireStatus === "open" && (
                <span className="inline-flex items-center gap-2 text-xs font-medium bg-vscode-highlight/10 text-vscode-highlight px-2.5 py-1 rounded-md border border-vscode-highlight/30">
                  <span
                    className="w-2 h-2 rounded-full bg-vscode-highlight animate-status-pulse"
                    aria-hidden="true"
                  />
                  Open to Opportunities {companyName && `(at ${companyName})`}
                </span>
              )}
              {hireStatus === "busy" && (
                <span className="inline-flex items-center gap-2 text-xs font-medium bg-vscode-sidebar text-vscode-comment px-2.5 py-1 rounded-md border border-vscode-border">
                  <span className="w-2 h-2 rounded-full bg-vscode-comment" aria-hidden="true" />
                  Working {companyName && `at ${companyName}`}
                </span>
              )}
            </div>

            {socialLinks.length > 0 && (
              <div className="flex flex-wrap gap-2.5 justify-center md:justify-start pt-1">
                {socialLinks.map((link) => {
                  const Icon = link.icon;
                  return (
                    <a
                      key={link.label}
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium bg-vscode-sidebar border border-vscode-border text-vscode-text hover:bg-vscode-surface2 hover:border-vscode-highlight/60 transition-colors duration-150 focus-ring"
                    >
                      <Icon size={14} className="text-vscode-comment group-hover:text-vscode-highlight transition-colors" aria-hidden="true" />
                      <span>{link.label}</span>
                      <ArrowUpRight
                        size={13}
                        className="text-vscode-comment group-hover:text-vscode-highlight transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-focus-visible:translate-x-0.5 group-focus-visible:-translate-y-0.5"
                        aria-hidden="true"
                      />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="bg-vscode-sidebar border border-vscode-border border-l-2 border-l-vscode-highlight p-5 rounded-lg text-sm sm:text-[15px] text-vscode-text leading-relaxed whitespace-pre-wrap">
          {bio}
        </div>
      </section>

      {/* Technical Stack */}
      <section className="space-y-5">
        <div className="border-b border-vscode-border pb-3">
          <h2 className="text-xl font-semibold text-vscode-text">Technical Stack</h2>
          <p className="text-xs text-vscode-comment mt-1">
            Core languages, backend ecosystems, data pipelines, and infrastructure tools.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {skills.map((skill, idx) => {
            const Icon = skill.icon;
            return (
              <div
                key={skill.category}
                className={`p-5 border border-vscode-border rounded-lg bg-vscode-sidebar/80 hover:border-vscode-border/80 transition-colors duration-150 animate-fade-up ${
                  STAGGER_CLASSES[idx] || ""
                }`}
              >
                <div className="flex items-center gap-2.5 font-semibold mb-3.5 text-sm text-vscode-text">
                  <Icon size={16} className={skill.iconColor} aria-hidden="true" />
                  <h3>{skill.category}</h3>
                </div>
                {skill.items.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {skill.items.map((item) => (
                      <span
                        key={item}
                        className="text-xs font-medium px-2.5 py-1 border border-vscode-border rounded-md bg-vscode-bg text-vscode-text"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-vscode-comment italic">
                    Skills unavailable from GitHub profile README.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Certificates */}
      <section className="space-y-5">
        <div className="border-b border-vscode-border pb-3">
          <h2 className="text-xl font-semibold text-vscode-text">Certificates</h2>
          <p className="text-xs text-vscode-comment mt-1">
            Verified credentials synced directly from the GitHub profile repository.
          </p>
        </div>

        {certificates.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {certificates.map((cert, idx) => (
              <a
                key={cert.link}
                href={cert.link}
                target="_blank"
                rel="noopener noreferrer"
                className={`group flex items-center justify-between gap-4 p-4 border border-vscode-border rounded-lg bg-vscode-sidebar/80 hover:bg-vscode-surface2/70 hover:border-vscode-highlight/50 transition-colors duration-150 focus-ring animate-fade-up ${
                  idx < STAGGER_CLASSES.length ? STAGGER_CLASSES[idx] : ""
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <FileCheck className="text-vscode-success w-5 h-5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <h3 className="font-semibold text-vscode-text text-sm truncate">
                      {cert.name}
                    </h3>
                    {cert.school && (
                      <p className="text-xs text-vscode-comment uppercase tracking-wide mt-0.5 truncate">
                        {cert.school}
                      </p>
                    )}
                  </div>
                </div>
                <ArrowUpRight
                  size={16}
                  className="text-vscode-comment opacity-80 group-hover:opacity-100 group-hover:text-vscode-highlight shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-focus-visible:translate-x-0.5 group-focus-visible:-translate-y-0.5"
                  aria-hidden="true"
                />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ))}
          </div>
        ) : (
          <div className="p-6 text-center border border-dashed border-vscode-border rounded-lg bg-vscode-sidebar/40">
            <p className="text-vscode-comment text-sm">No certificates available at the moment.</p>
          </div>
        )}
      </section>

      {/* Performance Analytics */}
      <section className="space-y-5">
        <div className="border-b border-vscode-border pb-3">
          <h2 className="text-xl font-semibold text-vscode-text">Event-Driven Telemetry</h2>
          <p className="text-xs text-vscode-comment mt-1">
            Real-time GitHub webhook ingestion metrics persisted in PostgreSQL via Redis Streams and Spring Boot.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 border border-vscode-border rounded-lg bg-vscode-sidebar/80 space-y-4">
            <h3 className="text-xs font-semibold text-vscode-comment uppercase tracking-wider flex items-center gap-2">
              <BarChart3 size={14} className="text-vscode-highlight" aria-hidden="true" />
              Recent Repository Activity (Last 100 Events)
            </h3>

            {topRepos.length > 0 ? (
              <div className="space-y-3.5">
                {topRepos.map(([name, count], idx) => (
                  <div key={name} className="space-y-1.5">
                    <div className="flex justify-between items-baseline gap-3 text-xs sm:text-sm font-mono tabular-nums">
                      <span className="text-vscode-text truncate">{name}</span>
                      <span className="text-vscode-highlight shrink-0">
                        {count} {count === 1 ? "commit" : "commits"}
                      </span>
                    </div>
                    <div className="h-1.5 bg-vscode-bg border border-vscode-border/60 rounded-full overflow-hidden">
                      <div
                        className={`h-full bg-vscode-highlight rounded-full animate-bar-grow ${
                          STAGGER_CLASSES[idx] || ""
                        }`}
                        style={{ width: `${(count / maxRepoCommits) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-6 px-4 text-center border border-dashed border-vscode-border rounded-lg bg-vscode-bg/50">
                <p className="text-vscode-comment text-sm">Awaiting telemetry data from GitHub.</p>
                <p className="text-xs text-vscode-comment mt-1">
                  Connect a GitHub webhook to start recording push events.
                </p>
              </div>
            )}
          </div>

          <div className="p-5 border border-vscode-border rounded-lg bg-vscode-sidebar/80 space-y-4">
            <h3 className="text-xs font-semibold text-vscode-comment uppercase tracking-wider flex items-center gap-2">
              <Activity size={14} className="text-vscode-success" aria-hidden="true" />
              Ingestion Overview
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 border border-vscode-border bg-vscode-bg rounded-md">
                <span className="text-xs text-vscode-comment block">Total Events</span>
                <span className="text-2xl font-bold font-mono tabular-nums text-vscode-success mt-1 block">
                  {telemetry.totalEvents}
                </span>
              </div>
              <div className="p-3.5 border border-vscode-border bg-vscode-bg rounded-md">
                <span className="text-xs text-vscode-comment block">Tracked Repos</span>
                <span className="text-2xl font-bold font-mono tabular-nums text-vscode-highlight mt-1 block">
                  {telemetry.trackedRepos}
                </span>
              </div>
              <div className="p-3.5 border border-vscode-border bg-vscode-bg rounded-md">
                <span className="text-xs text-vscode-comment block">Last Event</span>
                <span className="text-base font-semibold font-mono tabular-nums text-vscode-text mt-1.5 block truncate">
                  {formatRelativeTime(telemetry.lastEventAt)}
                </span>
              </div>
              <div className="p-3.5 border border-vscode-border bg-vscode-bg rounded-md">
                <span className="text-xs text-vscode-comment block">Recent Commits</span>
                <span className="text-2xl font-bold font-mono tabular-nums text-vscode-text mt-1 block">
                  {telemetry.recentCommits}
                </span>
              </div>
            </div>

            <div className="p-3.5 border border-vscode-border bg-vscode-bg rounded-md flex items-center gap-2.5 text-xs font-mono text-vscode-comment">
              <Workflow size={14} className="text-vscode-highlight shrink-0" aria-hidden="true" />
              <span className="truncate">
                GitHub Webhook → Redis Streams → Spring Boot → PostgreSQL
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
