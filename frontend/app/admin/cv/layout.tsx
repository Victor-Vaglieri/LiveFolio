import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import CVAdminNav from "@/components/CVAdminNav";
import { ADMIN_SESSION_COOKIE, verifySessionToken } from "@/lib/adminAuth";

export default function CVLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;

  if (!verifySessionToken(token, process.env.ADMIN_SECRET)) {
    redirect("/admin/login?next=/admin/cv");
  }

  return (
    <div lang="pt-BR" className="flex flex-col">
      <CVAdminNav />
      <div className="flex-1 pt-4">{children}</div>
    </div>
  );
}
