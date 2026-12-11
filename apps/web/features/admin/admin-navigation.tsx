"use client";

import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { usePathname } from "next/navigation";

const links = [
  ["Overview", "/admin"], ["Manage Users", "/admin/users"], ["Salary Transactions", "/admin/salary-transactions"],
  ["Pay-in Runs", "/admin/pay-ins"], ["Settings", "/admin/settings"],
] as const;

export function AdminNavigation() {
  const pathname = usePathname();
  return <nav aria-label="Admin navigation" className="flex flex-wrap justify-center gap-x-2 lg:gap-x-4">
    {links.map(([label, href]) => {
      const active = href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
      return <Link key={href} href={href} aria-current={active ? "page" : undefined}
        className={`flex min-h-11 items-center border-b-2 px-2 text-sm hover:text-link lg:min-h-[62px] ${active ? "border-[#33a7f5] font-semibold text-foreground" : "border-transparent text-slate-700"}`}>{label}</Link>;
    })}
  </nav>;
}
