import { Flag, Compass, Check, ChevronRight } from "lucide-react";

export const dynamic = "force-dynamic";

const STAGGER_CLASSES = ["stagger-1", "stagger-2", "stagger-3"];

export default function GoalsPage() {
  const milestones = [
    {
      title: "Core Infrastructure & Security",
      status: "completed" as const,
      tasks: [
        "Redis Streams ingestion pipeline (Upstash)",
        "Java 21 / Spring Boot 3 real-time event processing",
        "PostgreSQL persistence via Supabase connection pooler",
        "IPv4/IPv6 dual-stack routing compatibility",
        "Per-IP rate limiting for webhook protection",
        "SSL/TLS encryption for database connections",
        "Automated skill synchronization from GitHub profile analysis",
      ],
    },
    {
      title: "UI/UX & Design System",
      status: "completed" as const,
      tasks: [
        "Engineering Telemetry Workspace dark design system",
        "Dynamic repository & event analytics dashboard",
        "Responsive shell across desktop, tablet, and mobile",
        "Tokenized RGB CSS variables with WCAG AA contrast",
      ],
    },
    {
      title: "Recruitment & ATS Tooling",
      status: "completed" as const,
      tasks: [
        "Multi-variant CV PDF storage and preview",
        "Automated CV skill extraction & manual tagging",
        "Structured CV management workspace with filtering",
        "Customizable skills dictionary and job description matching",
      ],
    },
  ];

  return (
    <div className="max-w-5xl page-container animate-fade-up">
      <header className="space-y-2 border-b border-vscode-border pb-6">
        <div className="flex items-center gap-2 text-vscode-comment font-mono text-xs">
          <Flag size={14} aria-hidden="true" />
          <span>{"// goals.md — Architecture & Delivery Roadmap"}</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-vscode-text">Roadmap &amp; Goals</h1>
        <p className="text-sm text-vscode-comment">
          High-reliability backend architecture paired with transparent, real-time engineering visibility.
        </p>
      </header>

      <div className="space-y-10">
        {milestones.map((milestone, idx) => {
          const isCompleted = milestone.status === "completed";

          return (
            <section
              key={milestone.title}
              className={`relative pl-8 sm:pl-10 border-l-2 border-vscode-border space-y-4 animate-fade-up ${
                STAGGER_CLASSES[idx] || ""
              }`}
            >
              <div
                className={`absolute -left-[13px] top-0.5 w-6 h-6 rounded-full border-4 border-vscode-bg flex items-center justify-center ${
                  isCompleted
                    ? "bg-vscode-success text-vscode-bg"
                    : "bg-vscode-sidebar text-vscode-comment"
                }`}
                aria-hidden="true"
              >
                {isCompleted ? <Check size={12} strokeWidth={3} /> : <ChevronRight size={12} />}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-xl font-semibold text-vscode-text">{milestone.title}</h2>
                <span
                  className={`text-xs font-mono font-medium uppercase px-2.5 py-0.5 rounded-md border ${
                    isCompleted
                      ? "text-vscode-success border-vscode-success/30 bg-vscode-success/10"
                      : "text-vscode-comment border-vscode-border bg-vscode-sidebar"
                  }`}
                >
                  {milestone.status}
                </span>
              </div>

              <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {milestone.tasks.map((task) => (
                  <li
                    key={task}
                    className="flex items-start gap-2.5 text-sm text-vscode-text/90 bg-vscode-sidebar/80 p-3.5 rounded-lg border border-vscode-border"
                  >
                    {isCompleted ? (
                      <Check
                        size={15}
                        className="mt-0.5 text-vscode-success shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        size={15}
                        className="mt-0.5 text-vscode-comment shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>{task}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <section className="p-6 sm:p-8 border border-vscode-highlight/30 bg-vscode-sidebar rounded-lg flex flex-col md:flex-row items-start md:items-center gap-6">
        <div className="p-3 rounded-lg bg-vscode-highlight/10 border border-vscode-highlight/30 shrink-0">
          <Compass size={28} className="text-vscode-highlight" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h2 className="text-lg font-semibold text-vscode-text">The Engineering Mission</h2>
          <p className="text-sm text-vscode-comment leading-relaxed max-w-2xl">
            Continuously evolving the{" "}
            <strong className="font-semibold text-vscode-text">LiveFolio</strong> ecosystem to
            bridge the gap between open-source engineering and professional visibility. The system
            prioritizes <strong className="font-semibold text-vscode-text">low latency</strong>,{" "}
            <strong className="font-semibold text-vscode-text">high availability</strong>, and{" "}
            <strong className="font-semibold text-vscode-text">technical transparency</strong>.
          </p>
        </div>
      </section>
    </div>
  );
}
