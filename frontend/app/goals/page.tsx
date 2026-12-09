import { Flag, Compass, Check, ChevronRight } from "lucide-react";
import MotionReveal from "@/components/MotionReveal";

export const dynamic = "force-dynamic";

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
          <Flag size={14} className="text-vscode-highlight" aria-hidden="true" />
          <span>{"// goals.md — Architecture & Delivery Roadmap"}</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-vscode-heading">
          Roadmap &amp; Goals
        </h1>
        <p className="text-sm text-vscode-comment">
          High-reliability backend architecture paired with transparent, real-time engineering visibility.
        </p>
      </header>

      <div className="space-y-10">
        {milestones.map((milestone, idx) => {
          const isCompleted = milestone.status === "completed";

          return (
            <MotionReveal key={milestone.title} as="section" delay={idx * 70}>
              <div className="relative pl-8 sm:pl-10 space-y-4">
                {/* Gradient timeline spine */}
                <span
                  className="pointer-events-none absolute left-0 top-2 bottom-0 w-[2px] rounded-full bg-gradient-to-b from-vscode-success/75 via-vscode-border to-transparent"
                  aria-hidden="true"
                />

                <div
                  className={`absolute -left-[11px] top-0.5 w-6 h-6 rounded-full border-4 border-vscode-bg flex items-center justify-center ${
                    isCompleted
                      ? "bg-vscode-success text-vscode-bg shadow-[0_0_12px_rgba(115,201,145,0.45)]"
                      : "bg-vscode-sidebar text-vscode-comment"
                  }`}
                  aria-hidden="true"
                >
                  {isCompleted ? <Check size={12} strokeWidth={3} /> : <ChevronRight size={12} />}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-xl font-semibold tracking-tight text-vscode-heading">
                    {milestone.title}
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-mono font-medium uppercase px-2.5 py-0.5 rounded-md border ${
                      isCompleted
                        ? "text-vscode-success border-vscode-success/40 bg-vscode-success/[0.12] shadow-[inset_0_1px_0_rgba(115,201,145,0.18)]"
                        : "text-vscode-comment border-vscode-border bg-vscode-sidebar"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isCompleted ? "bg-vscode-success" : "bg-vscode-comment"
                      }`}
                      aria-hidden="true"
                    />
                    <span>{milestone.status}</span>
                  </span>
                </div>

                <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {milestone.tasks.map((task) => (
                    <li
                      key={task}
                      className="surface-card flex items-start gap-2.5 text-sm text-vscode-text/95 p-3.5 rounded-lg hover:border-vscode-highlight/40 hover:bg-vscode-surface2/55 transition-colors duration-150"
                    >
                      {isCompleted ? (
                        <span className="mt-0.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-vscode-success/15 text-vscode-success shrink-0">
                          <Check size={11} strokeWidth={2.75} aria-hidden="true" />
                        </span>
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
              </div>
            </MotionReveal>
          );
        })}
      </div>

      <MotionReveal delay={80}>
        <section className="surface-card relative overflow-hidden p-6 sm:p-8 border-vscode-highlight/35 rounded-lg flex flex-col md:flex-row items-start md:items-center gap-6">
          <span
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-vscode-highlight via-sky-400/80 to-transparent"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -top-20 -left-16 w-72 h-56 rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, rgba(57, 148, 188, 0.16) 0%, transparent 72%)",
            }}
            aria-hidden="true"
          />

          <div className="relative z-10 p-3.5 rounded-lg bg-vscode-highlight/[0.12] border border-vscode-highlight/40 shadow-[inset_0_1px_0_rgba(56,189,248,0.22)] shrink-0">
            <Compass size={28} className="text-sky-300" aria-hidden="true" />
          </div>
          <div className="relative z-10 space-y-2">
            <h2 className="text-lg font-semibold text-vscode-heading">The Engineering Mission</h2>
            <p className="text-sm text-vscode-comment leading-relaxed max-w-2xl">
              Continuously evolving the{" "}
              <strong className="font-semibold text-vscode-heading">LiveFolio</strong> ecosystem to
              bridge the gap between open-source engineering and professional visibility. The system
              prioritizes <strong className="font-semibold text-vscode-heading">low latency</strong>,{" "}
              <strong className="font-semibold text-vscode-heading">high availability</strong>, and{" "}
              <strong className="font-semibold text-vscode-heading">technical transparency</strong>.
            </p>
          </div>
        </section>
      </MotionReveal>
    </div>
  );
}
