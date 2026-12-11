import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { redirect } from "next/navigation";
import { RetryButton } from "../../components/ui/retry-button";
import { ScreenState } from "../../components/ui/screen-state";
import { buttonVariants } from "../../components/ui/button";
import { SkeletonText, skeletonSlots } from "../../components/ui/skeleton-text";
import listStyles from "../../components/ui/list-viewport.module.css";
import type { ReactNode } from "react";
import { DestinationTabs } from "./destination-tabs";
import styles from "./wallet-view.module.css";
import { destinationsApi } from "../../lib/server/destinations-api";

const beneficiaryPageSize = 20;

function BeneficiariesPanel({ children, footer, loading = false }: { children: ReactNode; footer?: ReactNode; loading?: boolean }) {
  return <section className={`${styles.panel} ${styles.beneficiaryPanel}`} aria-label="Beneficiaries" aria-busy={loading || undefined}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <DestinationTabs current="beneficiary" />
      <Link href="/beneficiaries/new" className={buttonVariants()}>Add Beneficiary</Link>
    </div>
    <div className={`${styles.beneficiaryCollection} ${listStyles.viewport}`}>{children}</div>
    <div className={styles.collectionFooter}>{footer}</div>
  </section>;
}

export function BeneficiariesSkeleton() {
  return <BeneficiariesPanel loading>
    <p role="status" className="sr-only">Loading beneficiaries…</p>
    <ul className={`${styles.cards} ${listStyles.placeholder}`} inert>
      {skeletonSlots(beneficiaryPageSize).map((key) => <li className={styles.walletCard} key={key}>
        <p className="font-semibold"><SkeletonText width={16} /></p>
        <p className="text-sm"><SkeletonText width={28} /></p>
        <span className="text-link">View Beneficiary →</span>
      </li>)}
    </ul>
  </BeneficiariesPanel>;
}

export async function BeneficiariesContent({ after }: { after?: string }) {
  const result = await destinationsApi.list("beneficiary", after, beneficiaryPageSize);
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" && after) redirect("/beneficiaries");
  return (
      <BeneficiariesPanel footer={result.status === "ok" && result.value.nextCursor &&
        <Link className="text-link" href={`/beneficiaries?after=${result.value.nextCursor}`}>More Beneficiaries</Link>}>
        {result.status !== "ok" ? <ScreenState description="We couldn’t load your beneficiaries."><RetryButton /></ScreenState>
          : result.value.items.length ? <ul className={styles.cards}>
            {result.value.items.map((item) => item.kind === "beneficiary" && (
              <li className={styles.walletCard} key={item.id}>
                <h2 className="break-words font-semibold">{item.name}</h2>
                <p className="text-sm text-muted-foreground">{item.category} · {item.bank.name} · {item.maskedAccountNumber}</p>
                <Link className="inline-flex items-center gap-2 text-link" href={`/beneficiaries/${item.id}`} aria-label={`View Beneficiary ${item.name}`}>View Beneficiary <span aria-hidden="true">→</span></Link>
              </li>
            ))}
          </ul> : <p className="rounded-2xl border border-border bg-card p-5 text-muted-foreground">No Beneficiaries yet.</p>}
      </BeneficiariesPanel>
  );
}
