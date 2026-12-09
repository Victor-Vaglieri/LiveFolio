import type { CSSProperties } from "react";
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
  Webhook,
  Layers,
  Cpu,
} from "lucide-react";
import { db } from "@/lib/db";
import { trackVisit } from "@/lib/tracking";
import { getAllSettings, initSettingsTable } from "@/lib/settings";
import SpotlightCard from "@/components/SpotlightCard";
import MotionReveal from "@/components/MotionReveal";

export const dynamic = "force-dynamic";

const GITHUB_USERNAME = process.env.GITHUB_USERNAME || "Victor-Vaglieri";
const GITHUB_URL = process.env.GITHUB_URL || "https://github.com/Victor-Vaglieri";
const LINKEDIN_URL =
  process.env.LINKEDIN_URL || "https://www.linkedin.com/in/victor-vaglieri-de-oliveira/";
const LEETCODE_URL =
  process.env.LEETCODE_URL || "https://leetcode.com/u/VictorVaglieri/";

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

const PIPELINE_NODES = [
  {
    name: "GitHub Webhook",
    detail: "Push trigger",
    icon: Webhook,
    accentHex: "#38BDF8",
    accentRgb: "56 189 248",
  },
  {
    name: "Redis Streams",
    detail: "Async event queue",
    icon: Layers,
    accentHex: "#E5A952",
    accentRgb: "229 169 82",
  },
  {
    name: "Spring Boot Worker",
    detail: "Java 21 consumer",
    icon: Cpu,
    accentHex: "#3994BC",
    accentRgb: "57 148 188",
  },
  {
    name: "PostgreSQL",
    detail: "Persistent store",
    icon: Database,
    accentHex: "#73C991",
    accentRgb: "115 201 145",
  },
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
      accentHex: "#3994BC",
      catRgb: "57 148 188",
    },
    {
      category: "AI & Data Engineering",
      items: readmeSkills.AI,
      icon: Sparkles,
      accentHex: "#38BDF8",
      catRgb: "56 189 248",
    },
    {
      category: "Databases & Messaging",
      items: readmeSkills.Databases,
      icon: Database,
      accentHex: "#73C991",
      catRgb: "115 201 145",
    },
    {
      category: "DevOps & Infrastructure",
      items: readmeSkills.DevOps,
      icon: Wrench,
      accentHex: "#E5A952",
      catRgb: "229 169 82",
    },
    {
      category: "Front-end",
      items: readmeSkills.Frontend,
      icon: Code,
      accentHex: "#818CF8",
      catRgb: "129 140 248",
    },
    {
      category: "Testing & Automation",
      items: readmeSkills.Testing,
      icon: ShieldCheck,
      accentHex: "#94A3B8",
      catRgb: "148 163 184",
    },
  ];

  const socialLinks = [
    {
      label: "GitHub",
      href: GITHUB_URL,
      icon: Github,
      accentHex: "#EEF2F6",
      accentRgb: "238 242 246",
      borderClass: "border-vscode-highlight/40 bg-vscode-highlight/[0.08]",
    },
    {
      label: "LinkedIn",
      href: LINKEDIN_URL,
      icon: Linkedin,
      accentHex: "#5EB8F5",
      accentRgb: "30 119 181",
      borderClass: "border-[#1E77B5]/45 bg-[#1E77B5]/[0.10]",
    },
    {
      label: "LeetCode",
      href: LEETCODE_URL,
      icon: Code2,
      accentHex: "#FFA116",
      accentRgb: "255 161 22",
      borderClass: "border-[#FFA116]/40 bg-[#FFA116]/[0.08]",
    },
  ];

  const topRepos = telemetry.repoStats.slice(0, 6);
  const maxRepoCommits = Math.max(...topRepos.map(([, count]) => count), 1);

  return (
    <div className="max-w-5xl page-container animate-fade-up">
      {/* Hero */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-vscode-comment font-mono text-xs">
          <span>{"// about.md — Engineer Profile & Live Telemetry"}</span>
          <span className="inline-flex items-center gap-2 text-[11px] px-2.5 py-0.5 rounded-full bg-vscode-sidebar/80 border border-vscode-border text-vscode-comment">
            <span className="w-1.5 h-1.5 rounded-full bg-vscode-highlight" aria-hidden="true" />
            <span>workspace: livefolio</span>
          </span>
        </div>

        <div className="flex flex-col md:flex-row items-center md:items-start gap-6 md:gap-8 border-b border-vscode-border/90 pb-8">
          <div className="relative shrink-0">
            <div
              className="pointer-events-none absolute -inset-2 rounded-full bg-vscode-highlight/15 blur-xl"
              aria-hidden="true"
            />
            <div className="relative w-32 h-32 md:w-40 md:h-40 rounded-full overflow-hidden border border-vscode-highlight/55 ring-4 ring-vscode-highlight/10 bg-vscode-sidebar shadow-[0_8px_28px_-8px_rgba(0,0,0,0.7)]">
              <img
                src={ghProfile.avatar_url}
                alt={`${ghProfile.name || ghProfile.login} profile photo`}
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="text-center md:text-left space-y-4 min-w-0 flex-1">
            <div className="space-y-2">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-vscode-heading">
                {ghProfile.name || ghProfile.login}
              </h1>
              <p className="text-base sm:text-lg text-sky-300/95 font-medium tracking-tight">
                {role}
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5 justify-center md:justify-start items-center">
              {hireStatus === "available" && (
                <span className="inline-flex items-center gap-2.5 text-xs font-medium bg-vscode-success/[0.11] text-vscode-success px-3 py-1.5 rounded-md border border-vscode-success/35 shadow-[inset_0_1px_0_rgba(115,201,145,0.18)]">
                  <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                    <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-vscode-success opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-vscode-success" />
                  </span>
                  Available for Hire
                </span>
              )}
              {hireStatus === "open" && (
                <span className="inline-flex items-center gap-2.5 text-xs font-medium bg-vscode-highlight/[0.12] text-sky-300 px-3 py-1.5 rounded-md border border-vscode-highlight/40 shadow-[inset_0_1px_0_rgba(57,148,188,0.2)]">
                  <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                    <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-vscode-highlight opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-vscode-highlight" />
                  </span>
                  Open to Opportunities {companyName && `(at ${companyName})`}
                </span>
              )}
              {hireStatus === "busy" && (
                <span className="inline-flex items-center gap-2 text-xs font-medium bg-vscode-sidebar text-vscode-comment px-3 py-1.5 rounded-md border border-vscode-border">
                  <span className="w-2 h-2 rounded-full bg-vscode-comment" aria-hidden="true" />
                  Working {companyName && `at ${companyName}`}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5 justify-center md:justify-start pt-1">
              {socialLinks.map((link) => {
                const Icon = link.icon;
                return (
                  <SpotlightCard
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`group inline-flex items-center gap-2.5 px-3.5 py-2 rounded-md text-xs font-medium text-vscode-heading ${link.borderClass}`}
                  >
                    <span
                      className="relative z-10 inline-flex items-center justify-center w-5 h-5 rounded border shrink-0 transition-transform duration-150 group-hover:scale-105"
                      style={{
                        backgroundColor: `rgb(${link.accentRgb} / 0.16)`,
                        borderColor: `rgb(${link.accentRgb} / 0.34)`,
                        color: link.accentHex,
                      }}
                      aria-hidden="true"
                    >
                      <Icon size={12} />
                    </span>
                    <span className="relative z-10">{link.label}</span>
                    <ArrowUpRight
                      size={13}
                      className="relative z-10 text-vscode-comment group-hover:text-vscode-heading transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-focus-visible:translate-x-0.5 group-focus-visible:-translate-y-0.5"
                      aria-hidden="true"
                    />
                    <span className="sr-only">(opens in a new tab)</span>
                  </SpotlightCard>
                );
              })}
            </div>
          </div>
        </div>

        <div className="surface-card relative overflow-hidden border-l-2 border-l-vscode-highlight p-5 sm:p-6 rounded-lg text-sm sm:text-[15px] text-vscode-text leading-relaxed whitespace-pre-wrap">
          <div
            className="pointer-events-none absolute inset-y-0 left-0 w-40 bg-gradient-to-r from-vscode-highlight/[0.07] to-transparent"
            aria-hidden="true"
          />
          <p className="relative z-10">{bio}</p>
        </div>
      </section>

      {/* Technical Stack */}
      <section className="space-y-5">
        <MotionReveal>
          <div className="border-b border-vscode-border pb-3">
            <h2 className="text-xl font-semibold tracking-tight text-vscode-heading">
              Technical Stack
            </h2>
            <p className="text-xs text-vscode-comment mt-1">
              Core languages, backend ecosystems, data pipelines, and infrastructure tools.
            </p>
          </div>
        </MotionReveal>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {skills.map((skill, idx) => {
            const Icon = skill.icon;
            const catStyle = { "--cat-rgb": skill.catRgb } as CSSProperties;

            return (
              <MotionReveal key={skill.category} delay={idx * 55}>
                <div style={catStyle} className="stack-card h-full p-5 rounded-lg">
                  <span
                    className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
                    style={{
                      background: `linear-gradient(90deg, ${skill.accentHex} 0%, ${skill.accentHex}66 48%, transparent 100%)`,
                    }}
                    aria-hidden="true"
                  />

                  <div className="flex items-center justify-between gap-2 mb-4">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="inline-flex items-center justify-center w-7 h-7 rounded-md border shrink-0"
                        style={{
                          backgroundColor: `rgb(${skill.catRgb} / 0.12)`,
                          borderColor: `rgb(${skill.catRgb} / 0.32)`,
                          color: skill.accentHex,
                        }}
                        aria-hidden="true"
                      >
                        <Icon size={15} />
                      </span>
                      <h3 className="font-semibold text-sm text-vscode-heading truncate">
                        {skill.category}
                      </h3>
                    </div>
                    {skill.items.length > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-vscode-comment shrink-0">
                        {skill.items.length}
                      </span>
                    )}
                  </div>

                  {skill.items.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {skill.items.map((item) => (
                        <span
                          key={item}
                          className="skill-pill text-xs font-medium px-2.5 py-1 rounded-md"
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
              </MotionReveal>
            );
          })}
        </div>
      </section>

      {/* Certificates */}
      <section className="space-y-5">
        <MotionReveal>
          <div className="border-b border-vscode-border pb-3">
            <h2 className="text-xl font-semibold tracking-tight text-vscode-heading">
              Certificates
            </h2>
            <p className="text-xs text-vscode-comment mt-1">
              Verified credentials synced directly from the GitHub profile repository.
            </p>
          </div>
        </MotionReveal>

        {certificates.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {certificates.map((cert, idx) => (
              <MotionReveal key={cert.link} delay={Math.min(idx, 7) * 45}>
                <SpotlightCard
                  href={cert.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between gap-4 p-4 rounded-lg h-full"
                >
                  <div className="relative z-10 flex items-center gap-3.5 min-w-0">
                    <div className="p-2 rounded-md bg-vscode-success/10 border border-vscode-success/25 text-vscode-success shrink-0">
                      <FileCheck className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-vscode-heading group-hover:text-sky-300 transition-colors text-sm truncate">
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
                    className="relative z-10 text-vscode-comment opacity-80 group-hover:opacity-100 group-hover:text-vscode-highlight shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-focus-visible:translate-x-0.5 group-focus-visible:-translate-y-0.5"
                    aria-hidden="true"
                  />
                  <span className="sr-only">(opens in a new tab)</span>
                </SpotlightCard>
              </MotionReveal>
            ))}
          </div>
        ) : (
          <div className="p-6 text-center border border-dashed border-vscode-border rounded-lg bg-vscode-sidebar/40">
            <p className="text-vscode-comment text-sm">No certificates available at the moment.</p>
          </div>
        )}
      </section>

      {/* Event-Driven Telemetry */}
      <section className="space-y-5">
        <MotionReveal>
          <div className="border-b border-vscode-border pb-3">
            <h2 className="text-xl font-semibold tracking-tight text-vscode-heading">
              Event-Driven Telemetry
            </h2>
            <p className="text-xs text-vscode-comment mt-1">
              Real-time GitHub webhook ingestion metrics persisted in PostgreSQL via Redis Streams and Spring Boot.
            </p>
          </div>
        </MotionReveal>

        {/* Live Asynchronous Ingestion Pipeline */}
        <MotionReveal delay={40}>
          <div className="surface-card relative overflow-hidden p-5 rounded-lg space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-vscode-comment">
                <Activity size={14} className="text-vscode-highlight" aria-hidden="true" />
                <span>Asynchronous Ingestion Pipeline</span>
              </div>
              <span className="inline-flex items-center gap-2 text-[11px] font-mono text-vscode-success bg-vscode-success/10 border border-vscode-success/25 px-2.5 py-0.5 rounded-full">
                <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                  <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-vscode-success opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-vscode-success" />
                </span>
                <span>stream active</span>
              </span>
            </div>

            <div className="flex flex-col md:flex-row md:items-center gap-2 md:gap-0">
              {PIPELINE_NODES.map((node, index) => {
                const Icon = node.icon;
                const isLast = index === PIPELINE_NODES.length - 1;

                return (
                  <div
                    key={node.name}
                    className="flex flex-col md:flex-row md:items-center md:flex-1 min-w-0"
                  >
                    <div className="surface-card-inset rounded-md px-3.5 py-3 flex items-center gap-3 md:flex-1 min-w-0 border hover:border-vscode-highlight/40 transition-colors">
                      <span
                        className="inline-flex items-center justify-center w-8 h-8 rounded-md border shrink-0"
                        style={{
                          backgroundColor: `rgb(${node.accentRgb} / 0.12)`,
                          borderColor: `rgb(${node.accentRgb} / 0.32)`,
                          color: node.accentHex,
                        }}
                        aria-hidden="true"
                      >
                        <Icon size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-vscode-heading truncate">
                          {node.name}
                        </p>
                        <p className="text-[11px] font-mono text-vscode-comment truncate">
                          {node.detail}
                        </p>
                      </div>
                    </div>

                    {!isLast && (
                      <>
                        {/* Horizontal connector on md+ */}
                        <div
                          className="hidden md:flex items-center w-8 lg:w-10 px-1 shrink-0"
                          aria-hidden="true"
                        >
                          <div className="relative w-full h-[2px] rounded-full bg-vscode-border/80 overflow-hidden">
                            <span
                              className="animate-pipeline-flow absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-sky-400 to-vscode-success"
                              style={{ animationDelay: `${index * 0.75}s` }}
                            />
                          </div>
                        </div>

                        {/* Vertical connector on mobile */}
                        <div
                          className="flex md:hidden justify-center py-0.5"
                          aria-hidden="true"
                        >
                          <div className="relative h-5 w-[2px] rounded-full bg-vscode-border/80 overflow-hidden">
                            <span
                              className="animate-pipeline-flow-y absolute inset-x-0 top-0 h-1/2 rounded-full bg-gradient-to-b from-transparent via-sky-400 to-vscode-success"
                              style={{ animationDelay: `${index * 0.75}s` }}
                            />
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </MotionReveal>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <MotionReveal delay={80}>
            <div className="surface-card h-full p-5 rounded-lg space-y-4">
              <h3 className="text-xs font-semibold text-vscode-comment uppercase tracking-wider flex items-center gap-2">
                <BarChart3 size={14} className="text-vscode-highlight" aria-hidden="true" />
                Recent Repository Activity (Last 100 Events)
              </h3>

              {topRepos.length > 0 ? (
                <div className="space-y-1.5">
                  {topRepos.map(([name, count], idx) => (
                    <div
                      key={name}
                      className="group space-y-1.5 rounded-md px-2.5 py-2 -mx-2.5 hover:bg-vscode-surface2/55 transition-colors duration-150"
                    >
                      <div className="flex justify-between items-baseline gap-3 text-xs sm:text-sm font-mono tabular-nums">
                        <span className="text-vscode-text group-hover:text-vscode-heading transition-colors truncate">
                          {name}
                        </span>
                        <span className="text-sky-300 font-medium shrink-0">
                          {count} {count === 1 ? "commit" : "commits"}
                        </span>
                      </div>
                      <div className="h-2 bg-vscode-bg border border-vscode-border/70 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r from-vscode-highlight/70 via-vscode-highlight to-sky-400/90 animate-bar-grow ${
                            idx === 0 ? "shadow-[0_0_10px_rgba(56,189,248,0.35)]" : ""
                          } ${STAGGER_CLASSES[idx] || ""}`}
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
          </MotionReveal>

          <MotionReveal delay={130}>
            <div className="surface-card h-full p-5 rounded-lg space-y-4">
              <h3 className="text-xs font-semibold text-vscode-comment uppercase tracking-wider flex items-center gap-2">
                <Activity size={14} className="text-vscode-success" aria-hidden="true" />
                Ingestion Overview
              </h3>

              <div className="grid grid-cols-2 gap-3">
                <SpotlightCard className="p-4 rounded-md bg-vscode-bg/80">
                  <div className="relative z-10 flex items-center gap-1.5 text-xs text-vscode-comment">
                    <span className="w-1.5 h-1.5 rounded-full bg-vscode-success" aria-hidden="true" />
                    <span>Total Events</span>
                  </div>
                  <span className="relative z-10 text-2xl font-bold font-mono tabular-nums text-vscode-heading mt-1.5 block">
                    {telemetry.totalEvents}
                  </span>
                </SpotlightCard>

                <SpotlightCard className="p-4 rounded-md bg-vscode-bg/80">
                  <div className="relative z-10 flex items-center gap-1.5 text-xs text-vscode-comment">
                    <span className="w-1.5 h-1.5 rounded-full bg-vscode-highlight" aria-hidden="true" />
                    <span>Tracked Repos</span>
                  </div>
                  <span className="relative z-10 text-2xl font-bold font-mono tabular-nums text-vscode-heading mt-1.5 block">
                    {telemetry.trackedRepos}
                  </span>
                </SpotlightCard>

                <SpotlightCard className="p-4 rounded-md bg-vscode-bg/80">
                  <div className="relative z-10 flex items-center gap-1.5 text-xs text-vscode-comment">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-400" aria-hidden="true" />
                    <span>Last Event</span>
                  </div>
                  <span className="relative z-10 text-lg font-semibold font-mono tabular-nums text-vscode-heading mt-2 block truncate">
                    {formatRelativeTime(telemetry.lastEventAt)}
                  </span>
                </SpotlightCard>

                <SpotlightCard className="p-4 rounded-md bg-vscode-bg/80">
                  <div className="relative z-10 flex items-center gap-1.5 text-xs text-vscode-comment">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                    <span>Recent Commits</span>
                  </div>
                  <span className="relative z-10 text-2xl font-bold font-mono tabular-nums text-vscode-heading mt-1.5 block">
                    {telemetry.recentCommits}
                  </span>
                </SpotlightCard>
              </div>
            </div>
          </MotionReveal>
        </div>
      </section>
    </div>
  );
}
