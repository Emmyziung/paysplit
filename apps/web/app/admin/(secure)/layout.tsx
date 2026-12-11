import { NavigationLink as Link } from "../../../components/ui/navigation-link";
import type { ReactNode } from "react";
import { Button } from "../../../components/ui/button";
import { exitAdmin } from "../../../features/admin/actions";
import { AdminNavigation } from "../../../features/admin/admin-navigation";
import { AdminBrand } from "../../../features/admin/admin-views";
import { requireAdmin } from "../../../lib/server/admin-api";

export const metadata = { robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { admin } = await requireAdmin();
  return <div className="flex min-h-dvh flex-col bg-[#f8fbfc]">
    <a href="#admin-main" className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:p-3">Skip to main content</a>
    <header className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-4 border-b border-slate-200 bg-white px-4 pt-3 sm:px-8 lg:grid-cols-[1fr_auto_1fr] lg:pt-0">
      <Link href="/admin" aria-label="PaySplit admin home"><AdminBrand /></Link>
      <div className="col-span-2 row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1"><AdminNavigation /></div>
      <div className="col-start-2 row-start-1 flex min-w-0 flex-wrap items-center justify-end gap-2 lg:col-start-3">
        <Link className="hidden min-w-0 truncate text-sm font-medium hover:underline sm:inline" href="/admin/settings">{admin.firstName} {admin.lastName}</Link>
        <form action={exitAdmin}><Button type="submit" variant="outline">Sign out</Button></form>
      </div>
    </header>
    <main id="admin-main" className="mx-auto flex w-full min-w-0 max-w-[90rem] flex-1 flex-col gap-5 px-4 py-6 sm:px-8 sm:py-9">{children}</main>
  </div>;
}
