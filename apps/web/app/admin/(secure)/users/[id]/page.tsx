import { adminCustomerDetail, adminIdParams, adminPaths } from "@paysplit/contracts/admin";
import { NavigationLink as Link } from "../../../../../components/ui/navigation-link";
import { notFound } from "next/navigation";
import { PayInForm } from "../../../../../features/admin/admin-forms";
import { AdminTable, ExecutionInfo, adminDate, eligibilityLabel, panel, statPanel, statusLabel, textLink } from "../../../../../features/admin/admin-views";
import { formatNaira } from "../../../../../features/destinations/money";
import { adminData, adminQuery, requireAdmin } from "../../../../../lib/server/admin-api";

export const metadata = { title: "Admin user detail" };

export default async function AdminUserDetail({ params }: { params: Promise<{ id: string }> }) {
  const parsed = adminIdParams.safeParse(await params);
  if (!parsed.success) notFound();
  const id = parsed.data.id;
  const [user, { admin }] = await Promise.all([adminData(adminPaths.customer.replace("{id}", id), adminCustomerDetail), requireAdmin()]);
  const canPayIn = admin.permissions.includes("admin:payin:test");
  return <>
    <Link className={textLink} href="/admin/users">Back to users</Link>
    <header className="rounded-2xl bg-slate-100 p-5 sm:p-7">
      <h1 className="text-2xl font-semibold sm:text-3xl">{[user.firstName, user.lastName].filter(Boolean).join(" ") || "Customer details"}</h1>
      <p className="mt-2 break-all text-sm text-muted-foreground">{user.email}</p>
    </header>
    <dl className="grid gap-3 sm:grid-cols-3">
      {[
        ["Wallets", user.destinations.filter(item => item.kind === "wallet").length],
        ["Beneficiaries", user.destinations.filter(item => item.kind === "beneficiary").length],
        ["Active split rules", user.rules.filter(item => item.status === "active").length],
      ].map(([label, value]) => <div className={statPanel} key={label}><dt className="text-sm text-slate-700">{label}</dt>
        <dd className="mt-5 text-2xl font-semibold tabular-nums">{value}</dd></div>)}
    </dl>
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <section className={`${panel} grid gap-3`}>
        <h2 className="font-semibold">Salary account and verification</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-sm">
          <dt>Verification</dt><dd className="capitalize">{statusLabel(user.verification)}</dd>
          <dt>Country</dt><dd>{user.country ?? "—"}</dd>
          <dt>Phone</dt><dd>{user.phone ?? "—"}</dd>
          <dt>Registered</dt><dd>{adminDate(user.joinedAt)}</dd>
          <dt>Salary account</dt><dd>{user.account?.last4 ? `${user.account.bankName ?? "Test Bank"} •••• ${user.account.last4}` : "Unavailable"}</dd>
        </dl>
        <Link className={textLink} href={adminQuery("/admin/salary-transactions", { customerId: user.id })}>View salary transactions</Link>
      </section>
      <section className={`${panel} grid gap-4`}>
        <h2 className="font-semibold">Initiate test pay-in</h2>
        {canPayIn ? <>
          <p className="text-sm text-muted-foreground">{eligibilityLabel[user.payInEligibility]}</p>
          <PayInForm customerId={id} available={user.payInEligibility === "eligible"} />
        </> : <p className="text-sm text-muted-foreground">This admin account has inspection access.</p>}
      </section>
    </div>
    <section className={panel}><h2 className="mb-3 font-semibold">Destinations</h2>
      <AdminTable title="Destinations" columns={["Name", "Type", "Category", "Details"]} rows={user.destinations.map(d => ({
        key: d.id, cells: [d.name, d.kind, d.category, d.bankName ? `${d.bankName} ${d.maskedAccount ?? ""}` : d.targetMinor ? formatNaira(d.targetMinor) : "—"],
      }))} />
    </section>
    <section className={panel}><h2 className="mb-3 font-semibold">Split rules</h2>
      <AdminTable title="Split rules" columns={["Rule", "Destination", "Allocation", "Priority", "Status"]} rows={user.rules.map(rule => ({
        key: rule.id, cells: [rule.name, rule.destinationName, rule.fixedMinor ? formatNaira(rule.fixedMinor) : `${(rule.basisPoints ?? 0) / 100}%`, rule.priority, statusLabel(rule.status)],
      }))} />
    </section>
    <section className={`${panel} grid gap-4`}><h2 className="font-semibold">Recent split executions</h2>
      {user.executions.length ? user.executions.map(execution => <details key={execution.id} className="rounded-lg border border-slate-200 p-4">
        <summary className="mb-2 cursor-pointer">{adminDate(execution.executedAt)} · {statusLabel(execution.status)}</summary>
        <ExecutionInfo execution={execution} />
      </details>) : <p className="text-sm text-muted-foreground">No split execution yet.</p>}
    </section>
  </>;
}
