import { ShieldCheck, Upload, LayoutList, Target, BookOpen, ArrowRight } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default function CVAdminHub({
  searchParams,
}: {
  searchParams: { secret?: string };
}) {
  const secret = process.env.ADMIN_SECRET;

  if (!secret || searchParams.secret !== secret) {
    return (
      <div className="flex items-center justify-center py-24 px-4">
        <div className="text-center space-y-3">
          <ShieldCheck className="w-12 h-12 mx-auto text-red-400" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-red-400">Acesso Negado</h1>
          <p className="text-sm text-vscode-comment">Chave de acesso inválida ou não informada.</p>
        </div>
      </div>
    );
  }

  const encodedSecret = encodeURIComponent(secret);

  const menuItems = [
    {
      title: "Upload de CV",
      description: "Adicione novos PDFs e faça a extração automática de tecnologias.",
      icon: Upload,
      href: `/admin/cv/upload?secret=${encodedSecret}`,
    },
    {
      title: "Gerenciar Base",
      description: "Visualize currículos salvos, edite tags manuais ou exclua variações.",
      icon: LayoutList,
      href: `/admin/cv/manage?secret=${encodedSecret}`,
    },
    {
      title: "Match de Vagas",
      description: "Compare requisitos de uma vaga com sua base para encontrar o melhor currículo.",
      icon: Target,
      href: `/admin/cv/match?secret=${encodedSecret}`,
    },
    {
      title: "Dicionário de Skills",
      description: "Gerencie as palavras-chave que o sistema busca automaticamente nos PDFs.",
      icon: BookOpen,
      href: `/admin/cv/skills?secret=${encodedSecret}`,
    },
  ];

  return (
    <div className="max-w-5xl mx-auto py-4 sm:py-6 space-y-8 animate-fade-up">
      <header className="border-b border-vscode-border pb-6">
        <p className="text-xs font-mono text-vscode-comment">{"// admin/cv"}</p>
        <h1 className="text-3xl font-bold tracking-tight text-vscode-text mt-1">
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
              className="group p-6 border border-vscode-border rounded-lg bg-vscode-sidebar/80 hover:border-vscode-highlight/60 hover:bg-vscode-surface2/70 transition-colors duration-150 flex flex-col gap-4 focus-ring"
            >
              <div className="p-2.5 bg-vscode-bg rounded-md w-fit border border-vscode-border group-hover:border-vscode-highlight/40 transition-colors">
                <Icon size={24} className="text-vscode-highlight" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-vscode-text group-hover:text-vscode-highlight transition-colors inline-flex items-center gap-2">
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
