"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState, useTransition } from "react";
import styles from "./transactions.module.css";

export function TransactionSearch({ search = "", scope }: { search?: string; scope: Record<string, string | undefined> }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [appliedSearch, setAppliedSearch] = useState(search);
  const [value, setValue] = useState(search);
  const input = useRef<HTMLInputElement>(null);

  if (appliedSearch !== search) {
    setAppliedSearch(search);
    setValue(search);
  }

  function navigate(term: string) {
    const query = new URLSearchParams();
    for (const [name, filter] of Object.entries(scope)) if (filter) query.set(name, filter);
    if (term) query.set("search", term);
    startTransition(() => router.push(query.size ? `/transactions?${query}` : "/transactions", { scroll: false }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending) navigate(value.trim());
  }

  function clear() {
    setValue("");
    input.current?.focus();
    if (search) navigate("");
  }

  return <search className={styles.search}>
    <form className={styles.searchField} action="/transactions" onSubmit={submit}
      aria-busy={pending} data-navigation-pending={pending ? "" : undefined}>
      {Object.entries(scope).map(([name, filter]) => filter && <input key={name} type="hidden" name={name} value={filter} />)}
      <button type="submit" aria-label="Search" disabled={pending}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <circle cx="10.5" cy="10.5" r="7.25" /><path d="m16 16 4 4" />
        </svg>
      </button>
      <input ref={input} name="search" type="search" aria-label="Search transactions" placeholder="Search"
        value={value} onChange={(event) => setValue(event.target.value)} maxLength={100} readOnly={pending} />
      {value && <button type="button" aria-label="Clear search" onClick={clear} disabled={pending}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>}
    </form>
  </search>;
}
