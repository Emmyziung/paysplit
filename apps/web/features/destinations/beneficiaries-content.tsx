import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonVariants } from "../../components/ui/button";
import { DestinationTabs } from "./destination-tabs";
import styles from "./wallet-view.module.css";
import { destinationsApi } from "../../lib/server/destinations-api";

export async function BeneficiariesContent({ after }: { after?: string }) {
  const result = await destinationsApi.list("beneficiary", after);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" && after) redirect("/beneficiaries");
  return (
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
  );
}
