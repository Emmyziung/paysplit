"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useTransition } from "react";
import styles from "./transactions.module.css";

export function TransactionFilters({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const query = new URLSearchParams();
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string" && value.trim()) query.append(name, value);
    }
    startTransition(() => router.push(query.size ? `/transactions?${query}` : "/transactions"));
  }

  return <form action="/transactions" onSubmit={submit} aria-busy={pending} data-navigation-pending={pending ? "" : undefined}>
    <fieldset className={styles.filters} disabled={pending}>{children}</fieldset>
  </form>;
}
