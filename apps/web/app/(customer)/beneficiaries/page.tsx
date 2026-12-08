import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonVariants } from "../../../components/ui/button";
import { AccountUnavailable } from "../../../features/customer/customer-shell";
import { DestinationTabs } from "../../../features/destinations/destination-tabs";
import styles from "../../../features/destinations/wallet-view.module.css";
import { WalletScreen } from "../../../features/destinations/wallet-view";
import { destinationsApi } from "../../../lib/server/destinations-api";
import { requireCustomer } from "../../../lib/server/require-customer";

export const metadata: Metadata = { title: "Beneficiaries" };

export default async function BeneficiariesPage({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  if (!await requireCustomer()) return <AccountUnavailable path="/beneficiaries" />;
  const after = resourceId.safeParse((await searchParams).after).data;
  const result = await destinationsApi.list("beneficiary", after);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" && after) redirect("/beneficiaries");
  return (
    <WalletScreen title="Destinations">
      <section className={styles.panel} aria-label="Beneficiaries">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <DestinationTabs current="beneficiary" />
          <Link href="/beneficiaries/new" className={buttonVariants()}>Add Beneficiary</Link>
        </div>
        {result.status === "ok" ? <>
          {result.value.items.length ? <ul className={styles.cards}>
            {result.value.items.map((item) => item.kind === "beneficiary" && (
              <li className={styles.walletCard} key={item.id}>
                <h2 className="break-words font-semibold">{item.name}</h2>
                <p className="text-sm text-muted-foreground">{item.category} · {item.bank.name} · {item.maskedAccountNumber}</p>
                <Link className="text-link" href={`/beneficiaries/${item.id}`} aria-label={`View Beneficiary ${item.name}`}>View Beneficiary →</Link>
              </li>
            ))}
          </ul> : <p className="rounded-2xl border border-border bg-card p-5 text-muted-foreground">No Beneficiaries yet.</p>}
          {result.value.nextCursor && <Link className="text-link" href={`/beneficiaries?after=${result.value.nextCursor}`}>More Beneficiaries</Link>}
        </> : <p role="alert">Could not load Beneficiaries. <Link className="text-link underline" href="/beneficiaries">Try again</Link></p>}
      </section>
    </WalletScreen>
  );
}
