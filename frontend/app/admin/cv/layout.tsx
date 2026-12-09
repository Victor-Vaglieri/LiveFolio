"use client";

import CVAdminNav from "@/components/CVAdminNav";
import { Suspense } from "react";

export default function CVLayout({ children }: { children: React.ReactNode }) {
  return (
    <div lang="pt-BR" className="flex flex-col">
      <Suspense
        fallback={
          <div className="h-12 bg-vscode-sidebar border-b border-vscode-border -mx-4 sm:-mx-6 -mt-4" />
        }
      >
        <CVAdminNav />
      </Suspense>
      <div className="flex-1 pt-4">{children}</div>
    </div>
  );
}
