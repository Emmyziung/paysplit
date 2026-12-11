import type { ReactNode } from "react";
import { LandingPage } from "../landing/landing-page";
import styles from "./account-modal.module.css";

export type AccountModalLayout = "sign-in" | "sign-up" | "email" | "recovery" | "welcome";

export function AccountModal({ layout, labelledBy, children }: {
  layout: AccountModalLayout;
  labelledBy: string;
  children: ReactNode;
}) {
  return (
    <main className={styles.stage} data-account-layout={layout} data-auth-screen={layout === "welcome" ? undefined : ""}>
      <div className={styles.backdrop} aria-hidden="true"><LandingPage interactive={false} /></div>
      <section className={styles.card} aria-labelledby={labelledBy}>
        {children}
      </section>
    </main>
  );
}
