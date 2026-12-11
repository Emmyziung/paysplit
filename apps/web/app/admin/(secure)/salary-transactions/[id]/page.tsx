import { adminIdParams, adminPaths, adminSalaryReceipt } from "@paysplit/contracts/admin";
import { NavigationLink as Link } from "../../../../../components/ui/navigation-link";
import { notFound } from "next/navigation";
import { adminDate, panel, statusLabel, textLink } from "../../../../../features/admin/admin-views";
import { formatNaira } from "../../../../../features/destinations/money";
import { adminData } from "../../../../../lib/server/admin-api";

export const metadata = { title: "Admin transaction detail" };

export default async function AdminTransaction({ params }: { params: Promise<{ id: string }> }) {
  const parsed = adminIdParams.safeParse(await params);
  if (!parsed.success) notFound();
  const receipt = await adminData(adminPaths.transaction.replace("{id}", parsed.data.id), adminSalaryReceipt);
  return <>
    <Link className={textLink} href="/admin/salary-transactions">Back to salary transactions</Link>
    <h1 className="text-2xl font-semibold sm:text-3xl">Salary deposit details</h1>
    <section className={`${panel} grid gap-4`}>
      <p className="text-lg font-semibold text-emerald-800">{formatNaira(receipt.amountMinor)} confirmed</p>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt>Customer</dt><dd><Link className={`${textLink} break-all`} href={`/admin/users/${receipt.customerId}`}>{receipt.customerEmail}</Link></dd></div>
        <div><dt>Provider reference</dt><dd className="break-all">{receipt.providerReference}</dd></div>
        <div><dt>Classification</dt><dd>{statusLabel(receipt.classification)}</dd></div>
        <div><dt>Salary month</dt><dd>{receipt.selectedMonth ?? "Awaiting classification or month selection"}</dd></div>
        <div><dt>Provider payment time</dt><dd>{adminDate(receipt.paidAt)}</dd></div>
        <div><dt>Ledger credit time</dt><dd>{adminDate(receipt.creditedAt)}</dd></div>
      </dl>
    </section>
  </>;
}
