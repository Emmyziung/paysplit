import { adminPaths, adminSalaryTransactions, adminTransactionQuery } from "@paysplit/contracts/admin";
import { NavigationLink as Link } from "../../../../components/ui/navigation-link";
import { Button } from "../../../../components/ui/button";
import { Input } from "../../../../components/ui/input";
import { Suspense } from "react";
import { AdminTable, NextPage, adminDate, panel, statusLabel, textLink } from "../../../../features/admin/admin-views";
import { formatNaira } from "../../../../features/destinations/money";
import { adminData, adminQuery } from "../../../../lib/server/admin-api";

export const metadata = { title: "Admin salary transactions" };

type Search = { customerId?: string; from?: string; to?: string; classification?: string; after?: string };
const columns = ["Customer", "Amount", "Classification", "Paid at", "Reference"];
const pageSize = adminTransactionQuery.parse({}).limit;

export default async function AdminTransactions({ searchParams }: { searchParams: Promise<Search> }) {
  const requested = await searchParams;
  const checked = adminTransactionQuery.safeParse(Object.fromEntries(Object.entries(requested).filter(([, value]) => value !== "")));
  const selected = checked.success ? checked.data : undefined;
  const filters = { customerId: selected?.customerId, from: selected?.from, to: selected?.to, classification: selected?.classification };
  return <>
    <h1 className="text-2xl font-semibold sm:text-3xl">Salary transactions</h1>
    <section className={`${panel} flex flex-1 flex-col gap-4`}>
      <form className="flex flex-wrap items-end gap-3 text-sm" action="/admin/salary-transactions">
        {filters.customerId && <input type="hidden" name="customerId" value={filters.customerId} />}
        <label className="grid gap-1" htmlFor="salary-date-from">From<Input id="salary-date-from" type="date" name="from" defaultValue={filters.from} /></label>
        <label className="grid gap-1" htmlFor="salary-date-through">Through<Input id="salary-date-through" type="date" name="to" defaultValue={filters.to} /></label>
        <label className="grid gap-1">Classification<select className="min-h-11 rounded-lg px-3" name="classification" defaultValue={filters.classification ?? ""}>
          <option value="">All deposits</option><option value="salary">Salary</option><option value="unclassified">Unclassified</option><option value="not_salary">Other deposit</option>
        </select></label>
        <Button type="submit" variant="outline">Apply filters</Button>
        {filters.customerId && <Link className={textLink} href="/admin/salary-transactions">Show all users</Link>}
      </form>
      {!checked.success && <p role="alert" className="text-sm text-destructive">Check the selected filters.</p>}
      <Suspense fallback={<AdminTable title="Salary transactions" columns={columns} rows={[]} reserve={pageSize} fill loading />}>
        <SalaryTransactionResults filters={filters} after={selected?.after} />
      </Suspense>
    </section>
  </>;
}

async function SalaryTransactionResults({ filters, after }: { filters: Omit<Search, "after">; after?: string }) {
  const page = await adminData(adminQuery(adminPaths.transactions, { ...filters, after }), adminSalaryTransactions);
  return <>
    <AdminTable title="Salary transactions" columns={columns} fill
      rows={page.items.map(item => ({ key: item.id, cells: [item.customerEmail, formatNaira(item.amountMinor),
        statusLabel(item.classification), adminDate(item.paidAt), <Link key={item.id} className={textLink} href={`/admin/salary-transactions/${item.id}`}>{item.providerReference}</Link>,
      ] }))} />
    <NextPage path="/admin/salary-transactions" cursor={page.nextCursor} query={filters} />
  </>;
}
