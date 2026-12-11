import { adminCustomers, adminOverview, adminPaths, adminSalaryTransactions } from "@paysplit/contracts/admin";
import { NavigationLink as Link } from "../../../components/ui/navigation-link";
import { SkeletonText } from "../../../components/ui/skeleton-text";
import { Suspense } from "react";
import { AdminTable, adminDate, panel, statPanel, statusLabel, textLink } from "../../../features/admin/admin-views";
import { formatNaira } from "../../../features/destinations/money";
import { adminData, adminQuery, requireAdmin } from "../../../lib/server/admin-api";

export const metadata = { title: "Admin overview" };

async function readOverview() {
  const [info, users, salary, { admin }] = await Promise.all([
    adminData(adminPaths.overview, adminOverview),
    adminData(adminQuery(adminPaths.customers, { limit: "5" }), adminCustomers),
    adminData(adminQuery(adminPaths.transactions, { limit: "5", classification: "salary" }), adminSalaryTransactions),
    requireAdmin(),
  ]);
  return { info, users, salary, admin };
}

async function AdminOverviewContent() {
  return <AdminOverviewView data={await readOverview()} />;
}

export default function AdminOverviewPage() {
  return <Suspense fallback={<AdminOverviewView />}><AdminOverviewContent /></Suspense>;
}

function AdminOverviewView({ data }: { data?: Awaited<ReturnType<typeof readOverview>> }) {
  const { info, users, salary, admin } = data ?? {};
  const stats = [
    ["Registered users", info?.totalCustomers], ["Verified users", info?.verifiedCustomers],
    ["Unverified users", info?.unverifiedCustomers], ["Confirmed salary", info ? formatNaira(info.confirmedSalaryMinor) : undefined],
  ] as const;
  return <>
    <header><h1 className="text-2xl font-semibold sm:text-3xl">Admin overview</h1>
      <p className="mt-2 text-sm text-muted-foreground">Welcome, {admin?.firstName ?? <SkeletonText width={9} />} · Paystack Test Mode</p></header>
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-busy={!data || undefined}>
      {stats.map(([label, value]) => <div className={statPanel} key={label}><dt className="text-sm text-slate-700">{label}</dt><dd className="mt-5 break-words text-2xl font-semibold tabular-nums sm:mt-8">{value ?? <SkeletonText width={7} />}</dd></div>)}
    </dl>
    <div className={`${panel} grid gap-4 xl:grid-cols-2`}>
      <section className="grid min-w-0 content-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <h2 className="font-semibold">Recent users</h2>
        <AdminTable title="Recent users" columns={["User", "Verification"]} reserve={5} loading={!users} rows={users?.items.map(user => ({
          key: user.id, cells: [<Link className={`${textLink} break-all`} key={user.id} href={`/admin/users/${user.id}`}>{[user.firstName, user.lastName].filter(Boolean).join(" ") || user.email}</Link>,
            statusLabel(user.verification)],
        })) ?? []} />
        <Link className={`${textLink} justify-self-end text-sm`} href="/admin/users">View all users</Link>
      </section>
      <section className="grid min-w-0 content-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <h2 className="font-semibold">Recent salary payments</h2>
        <AdminTable title="Recent salary payments" columns={["User", "Amount", "Paid at"]} reserve={5} loading={!salary} rows={salary?.items.map(item => ({
          key: item.id, cells: [<Link className={`${textLink} break-all`} key={item.id} href={`/admin/salary-transactions/${item.id}`}>{item.customerEmail}</Link>,
            formatNaira(item.amountMinor), adminDate(item.paidAt)],
        })) ?? []} />
        <Link className={`${textLink} justify-self-end text-sm`} href="/admin/salary-transactions">View salary transactions</Link>
      </section>
    </div>
  </>;
}
