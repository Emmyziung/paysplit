import { adminCustomers, adminOverview, adminPaths } from "@paysplit/contracts/admin";
import { NavigationLink as Link } from "../../../../components/ui/navigation-link";
import { Button } from "../../../../components/ui/button";
import { Input } from "../../../../components/ui/input";
import { AdminTable, NextPage, eligibilityLabel, panel, statPanel, statusLabel, textLink } from "../../../../features/admin/admin-views";
import { adminData, adminQuery } from "../../../../lib/server/admin-api";

export const metadata = { title: "Admin users" };

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ search?: string; after?: string }> }) {
  const { search, after } = await searchParams;
  const [users, overview] = await Promise.all([adminData(adminQuery(adminPaths.customers, { search, after }), adminCustomers),
    adminData(adminPaths.overview, adminOverview)]);
  const counts = [["Registered users", overview.totalCustomers], ["Verified users", overview.verifiedCustomers],
    ["Unverified users", overview.unverifiedCustomers]] as const;
  return <>
    <h1 className="text-2xl font-semibold sm:text-3xl">Users</h1>
    <dl className="grid gap-3 sm:grid-cols-3">{counts.map(([label, value]) =>
      <div className={statPanel} key={label}><dt className="text-sm text-slate-700">{label}</dt><dd className="mt-5 text-2xl font-semibold tabular-nums sm:mt-8">{value}</dd></div>)}</dl>
    <section className={`${panel} grid gap-4`}>
      <form className="flex flex-wrap items-center gap-2" action="/admin/users">
        <Input type="search" name="search" aria-label="Search users by name or email" placeholder="Search by name or email" defaultValue={search} maxLength={80} className="w-full sm:w-72" />
        <Button type="submit" variant="outline">Search</Button>
      </form>
      <AdminTable title="Users" columns={["User", "Country", "Verification", "Test pay-in"]}
        rows={users.items.map(user => ({ key: user.id, cells: [
          <div key={user.id} className="grid"><Link className={textLink} href={`/admin/users/${user.id}`}>{[user.firstName, user.lastName].filter(Boolean).join(" ") || user.email}</Link>
            <span className="break-all text-xs text-muted-foreground">{user.email}</span></div>,
          user.country ?? "—", statusLabel(user.verification), eligibilityLabel[user.payInEligibility],
        ] }))} />
      <NextPage path="/admin/users" cursor={users.nextCursor} query={{ search }} />
    </section>
  </>;
}
