import { adminCustomerQuery, adminCustomers, adminOverview, adminPaths } from "@paysplit/contracts/admin";
import { NavigationLink as Link } from "../../../../components/ui/navigation-link";
import { Button } from "../../../../components/ui/button";
import { Input } from "../../../../components/ui/input";
import { SkeletonText } from "../../../../components/ui/skeleton-text";
import { Suspense } from "react";
import type { z } from "zod";
import { AdminTable, NextPage, eligibilityLabel, panel, statPanel, statusLabel, textLink } from "../../../../features/admin/admin-views";
import { adminData, adminQuery } from "../../../../lib/server/admin-api";

export const metadata = { title: "Admin users" };
const columns = ["User", "Country", "Verification", "Test pay-in"];
const pageSize = adminCustomerQuery.parse({}).limit;

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ search?: string; after?: string }> }) {
  const { search, after } = await searchParams;
  const users = adminData(adminQuery(adminPaths.customers, { search, after }), adminCustomers);
  const overview = adminData(adminPaths.overview, adminOverview);
  return <>
    <h1 className="text-2xl font-semibold sm:text-3xl">Users</h1>
    <Suspense fallback={<UserCounts />}><LoadedUserCounts source={overview} /></Suspense>
    <section className={`${panel} grid gap-4`}>
      <form className="flex flex-wrap items-center gap-2" action="/admin/users">
        <Input type="search" name="search" aria-label="Search users by name or email" placeholder="Search by name or email" defaultValue={search} maxLength={80} className="w-full sm:w-72" />
        <Button type="submit" variant="outline">Search</Button>
      </form>
      <Suspense fallback={<AdminTable title="Users" columns={columns} rows={[]} reserve={pageSize} rowHeight={64} loading />}>
        <UserResults source={users} search={search} />
      </Suspense>
    </section>
  </>;
}

async function LoadedUserCounts({ source }: { source: Promise<z.infer<typeof adminOverview>> }) {
  return <UserCounts overview={await source} />;
}

function UserCounts({ overview }: { overview?: z.infer<typeof adminOverview> }) {
  const counts = [["Registered users", overview?.totalCustomers], ["Verified users", overview?.verifiedCustomers],
    ["Unverified users", overview?.unverifiedCustomers]] as const;
  return <dl className="grid gap-3 sm:grid-cols-3" aria-busy={!overview || undefined}>{counts.map(([label, value]) =>
    <div className={statPanel} key={label}><dt className="text-sm text-slate-700">{label}</dt>
      <dd className="mt-5 text-2xl font-semibold tabular-nums sm:mt-8">{value ?? <SkeletonText width={6} />}</dd></div>)}</dl>;
}

async function UserResults({ source, search }: { source: Promise<z.infer<typeof adminCustomers>>; search?: string }) {
  const users = await source;
  return <>
    <AdminTable title="Users" columns={columns} reserve={pageSize} rowHeight={64}
      rows={users.items.map(user => ({ key: user.id, cells: [
        <div key={user.id} className="grid"><Link className={textLink} href={`/admin/users/${user.id}`}>{[user.firstName, user.lastName].filter(Boolean).join(" ") || user.email}</Link>
          <span className="break-all text-xs text-muted-foreground">{user.email}</span></div>,
        user.country ?? "—", statusLabel(user.verification), eligibilityLabel[user.payInEligibility],
      ] }))} />
    <NextPage path="/admin/users" cursor={users.nextCursor} query={{ search }} />
  </>;
}
