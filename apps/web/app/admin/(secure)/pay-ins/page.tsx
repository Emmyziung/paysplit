import { adminPageQuery, adminPaths, adminPayInRuns } from "@paysplit/contracts/admin";
import { NavigationLink as Link } from "../../../../components/ui/navigation-link";
import { Suspense } from "react";
import { AdminTable, NextPage, adminDate, panel, runLabel, textLink } from "../../../../features/admin/admin-views";
import { formatNaira } from "../../../../features/destinations/money";
import { adminData, adminQuery } from "../../../../lib/server/admin-api";

export const metadata = { title: "Admin pay-in runs" };
const columns = ["Requested", "Customer", "Operator", "Amount", "Deposit status"];
const pageSize = adminPageQuery.parse({}).limit;

export default async function AdminRuns({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  const { after } = await searchParams;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-semibold sm:text-3xl">Pay-in runs</h1>
      <Link className={textLink} href="/admin/users">Find a user</Link>
    </div>
    <section className={`${panel} flex flex-1 flex-col gap-4`}>
      <Suspense fallback={<AdminTable title="Pay-in runs" columns={columns} rows={[]} reserve={pageSize} fill loading />}>
        <PayInResults after={after} />
      </Suspense>
    </section>
  </>;
}

async function PayInResults({ after }: { after?: string }) {
  const page = await adminData(adminQuery(adminPaths.runs, { after }), adminPayInRuns);
  return <>
    <AdminTable title="Pay-in runs" columns={columns} fill
      rows={page.items.map(run => ({ key: run.id, cells: [
        <Link className={textLink} key={run.id} href={`/admin/pay-ins/${run.id}`}>{adminDate(run.initiatedAt)}</Link>,
        run.customerEmail, run.operatorEmail, formatNaira(run.amountMinor), runLabel[run.status],
      ] }))} />
    <NextPage path="/admin/pay-ins" cursor={page.nextCursor} />
  </>;
}
