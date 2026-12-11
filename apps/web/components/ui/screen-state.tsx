import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./screen-state.module.css";

export function ScreenState({ kind = "error", description, back, children, page = false }: {
  kind?: "error" | "not-found";
  description?: string;
  back?: { href: string; label: string };
  children?: ReactNode;
  page?: boolean;
}) {
  const missing = kind === "not-found";
  const Container = page ? "main" : "section";
  const Heading = page ? "h1" : "h2";

  return (
    <Container className={page ? styles.page : styles.region}>
      <div className={styles.card} data-kind={kind}>
        <div className={styles.illustration} aria-hidden="true">
          <span className={styles.triangle}><span>!</span></span>
        </div>
        <Heading>{missing ? "404 — Page not found" : "Something went wrong"}</Heading>
        <p>{description ?? (missing ? "The page may have moved or is no longer available." : "We couldn’t load this page. Please try again.")}</p>
        {(children || back) && <div className={styles.actions}>
          {children}
          {back && <Link href={back.href} className={styles.back}>{back.label}</Link>}
        </div>}
      </div>
    </Container>
  );
}
