import { adminIdParams, adminPaths, adminPayInDetail } from "@paysplit/contracts/admin";
import { NavigationLink as Link } from "../../../../../components/ui/navigation-link";
import { notFound } from "next/navigation";
import { RefreshRun } from "../../../../../features/admin/admin-forms";
import { ExecutionInfo, adminDate, panel, runLabel, splitLabel, textLink } from "../../../../../features/admin/admin-views";
import { formatNaira } from "../../../../../features/destinations/money";
import { adminData } from "../../../../../lib/server/admin-api";

export const metadata = { title: "Admin pay-in details" };

export default async function AdminRunDetail({ params }: { params: Promise<{ id: string }> }) {
  const parsed = adminIdParams.safeParse(await params);
  if (!parsed.success) notFound();
  const run = await adminData(adminPaths.run.replace("{id}", parsed.data.id), adminPayInDetail);
  return <>
    <Link className={textLink} href="/admin/pay-ins">Back to pay-in runs</Link>
    <header className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold sm:text-3xl">Test pay-in details</h1>
      <RefreshRun pending={run.status === "pending" || run.splitState === "queued" || run.execution?.status === "pending"} />
    </header>
    <section className={`${panel} grid gap-4`}>
      <h2 className="font-semibold">{runLabel[run.status]}</h2>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt>Requested amount</dt><dd>{formatNaira(run.amountMinor)}</dd></div>
        <div><dt>Confirmed amount</dt><dd>{run.receipt ? formatNaira(run.receipt.amountMinor) : run.status === "failed" ? formatNaira("0") : "Awaiting verified receipt"}</dd></div>
        <div><dt>Customer</dt><dd><Link className={`${textLink} break-all`} href={`/admin/users/${run.customerId}`}>{run.customerEmail}</Link></dd></div>
        <div><dt>Operator</dt><dd className="break-all">{run.operatorEmail}</dd></div>
        <div><dt>Requested at</dt><dd>{adminDate(run.initiatedAt)}</dd></div>
        {run.receipt && <div><dt>Provider reference</dt><dd><Link className={`${textLink} break-all`} href={`/admin/salary-transactions/${run.receipt.id}`}>{run.receipt.providerReference}</Link></dd></div>}
      </dl>
      {run.failureReason && <p className="text-sm text-destructive">{run.failureReason}</p>}
    </section>
    <section className={`${panel} grid gap-4`}>
      <h2 className="font-semibold">Split progress</h2>
      {run.reconciliationBlocked && <p role="status" className="text-sm text-destructive">Further spending is on hold pending provider reconciliation.</p>}
      {run.waitingForVerification && <p role="status" className="text-sm text-muted-foreground">Remaining rules are waiting for verification.</p>}
      {run.execution ? <ExecutionInfo execution={run.execution} /> : <p className="text-sm text-muted-foreground">
        {run.status === "failed" ? "Pay-in failed before split execution" : splitLabel[run.splitState]}
      </p>}
    </section>
  </>;
}
