import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Upload, LayoutList, Target, BookOpen, ArrowRight } from "lucide-react";
import Link from "next/link";
import { ADMIN_SESSION_COOKIE, verifySessionToken } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

export default function CVAdminHub() {
  const cookieStore = cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;

  if (!verifySessionToken(token, process.env.ADMIN_SECRET)) {
    redirect("/admin/login?next=/admin/cv");
  }

  const menuItems = [
    {
      title: "Upload de CV",
      description: "Adicione novos PDFs e faça a extração automática de tecnologias.",
      icon: Upload,
      href: "/admin/cv/upload",
    },
    {
      title: "Gerenciar Base",
      description: "Visualize currículos salvos, edite tags manuais ou exclua variações.",
      icon: LayoutList,
      href: "/admin/cv/manage",
    },
    {
      title: "Match de Vagas",
      description: "Compare requisitos de uma vaga com sua base para encontrar o melhor currículo.",
      icon: Target,
      href: "/admin/cv/match",
    },
    {
      title: "Dicionário de Skills",
      description: "Gerencie as palavras-chave que o sistema busca automaticamente nos PDFs.",
      icon: BookOpen,
      href: "/admin/cv/skills",
    },
  ];

  return (
    <div className="max-w-5xl mx-auto py-4 sm:py-6 space-y-8 animate-fade-up">
      <header className="border-b border-vscode-border pb-6">
        <p className="text-xs font-mono text-vscode-comment">{"// admin/cv"}</p>
        <h1 className="text-3xl font-bold tracking-tight text-vscode-heading mt-1">
          CV Dinâmico &amp; ATS
        </h1>
        <p className="text-sm text-vscode-comment mt-1">
          Gerencie suas variações de currículo e otimize a aderência para cada vaga.
        </p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {menuItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.title}
              href={item.href}
              className="surface-card group p-6 rounded-lg hover:border-vscode-highlight/50 hover:bg-vscode-surface2/70 transition-colors duration-150 flex flex-col gap-4 focus-ring"
            >
              <div className="p-2.5 bg-vscode-bg rounded-md w-fit border border-vscode-border group-hover:border-vscode-highlight/40 transition-colors">
                <Icon size={24} className="text-vscode-highlight" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-vscode-heading group-hover:text-sky-300 transition-colors inline-flex items-center gap-2">
                  <span>{item.title}</span>
                  <ArrowRight
                    size={16}
                    className="transition-transform duration-150 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </h2>
                <p className="text-sm text-vscode-comment leading-relaxed">{item.description}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
