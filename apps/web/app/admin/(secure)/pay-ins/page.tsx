import { adminPaths, adminPayInRuns } from "@paysplit/contracts/admin";
import { NavigationLink as Link } from "../../../../components/ui/navigation-link";
import { AdminTable, NextPage, adminDate, panel, runLabel, textLink } from "../../../../features/admin/admin-views";
import { formatNaira } from "../../../../features/destinations/money";
import { adminData, adminQuery } from "../../../../lib/server/admin-api";

export const metadata = { title: "Admin pay-in runs" };

export default async function AdminRuns({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  const { after } = await searchParams;
  const page = await adminData(adminQuery(adminPaths.runs, { after }), adminPayInRuns);
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-semibold sm:text-3xl">Pay-in runs</h1>
      <Link className={textLink} href="/admin/users">Find a user</Link>
    </div>
    <section className={`${panel} grid gap-4`}>
      <AdminTable title="Pay-in runs" columns={["Requested", "Customer", "Operator", "Amount", "Deposit status"]}
        rows={page.items.map(run => ({ key: run.id, cells: [
          <Link className={textLink} key={run.id} href={`/admin/pay-ins/${run.id}`}>{adminDate(run.initiatedAt)}</Link>,
          run.customerEmail, run.operatorEmail, formatNaira(run.amountMinor), runLabel[run.status],
        ] }))} />
      <NextPage path="/admin/pay-ins" cursor={page.nextCursor} />
    </section>
  </>;
}
