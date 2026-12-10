import { AdminSettingsForms } from "../../../../features/admin/admin-forms";
import { panel, statPanel } from "../../../../features/admin/admin-views";
import { requireAdmin } from "../../../../lib/server/admin-api";

export const metadata = { title: "Admin settings" };

export default async function AdminSettings() {
  const { admin } = await requireAdmin();
  return <><h1 className="text-2xl font-semibold sm:text-3xl">Admin settings</h1>
    <div className={`${panel} grid items-start gap-4 md:grid-cols-[1fr_2fr]`}>
      <aside className={statPanel}>
        <p className="text-lg font-semibold">{admin.firstName} {admin.lastName}</p>
        <p className="mt-2 break-all text-sm">{admin.email}</p>
        <p className="mt-3 text-sm text-muted-foreground">{admin.permissions.includes("admin:payin:test") ? "Pay-in operator" : "Inspection admin"}</p>
      </aside>
      <AdminSettingsForms admin={admin} />
    </div>
  </>;
}
