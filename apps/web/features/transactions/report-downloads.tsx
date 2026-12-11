"use client";

import { useState, type FormEvent, type MouseEvent } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button, buttonVariants } from "../../components/ui/button";
import styles from "./transactions.module.css";

async function saveReport(url: string, options?: { share?: boolean; input?: { currentPassword: string } }) {
  const input = options?.input;
  const response = await fetch(url, {
    cache: "no-store",
    ...(input ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) } : {}),
  });
  if (!response.ok) {
    const problem: { title?: string; errors?: Record<string, string[]> } | null = await response.json().catch(() => null);
    const detail = Object.values(problem?.errors ?? {}).flat()[0];
    throw new Error(detail ?? problem?.title ?? "This download is temporarily unavailable.");
  }
  const disposition = response.headers.get("Content-Disposition");
  const filename = disposition?.match(/(?:^|;\s*)filename="?([a-z0-9.-]+)"?(?:;|$)/i)?.[1] ?? "paysplit-report";
  const blob = await response.blob();
  if (options?.share) {
    const file = new File([blob], filename, { type: blob.type });
    const data = { files: [file] };
    if (navigator.canShare?.(data)) {
      try {
        await navigator.share(data);
        return "Receipt shared.";
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return "";
      }
    }
  }
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
  return "Download started.";
}

function useReportDownload() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  async function download(url: string, options?: Parameters<typeof saveReport>[1]) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    setMessage("");
    try {
      setMessage(await saveReport(url, options));
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "This download is temporarily unavailable.");
    } finally {
      setPending(false);
    }
  }
  return { pending, message, failed, download };
}

export function ReceiptActions({ transactionId }: { transactionId: string }) {
  const href = `/transactions/${encodeURIComponent(transactionId)}/receipt`;
  const { pending, message, failed, download } = useReportDownload();
  function onDownload(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    void download(href);
  }
  return <div className={styles.exportActions} aria-busy={pending}>
    <a className={buttonVariants()} href={href} onClick={onDownload} download>Download receipt PDF</a>
    <button type="button" className={styles.exportSecondary} onClick={() => void download(href, { share: true })} disabled={pending}>Share receipt</button>
    {pending ? <BrandLoader label="Preparing receipt…" /> : message && <p role={failed ? "alert" : "status"}>{message}</p>}
  </div>;
}

export function StatementForm({ today }: { today: string }) {
  const { pending, message, failed, download } = useReportDownload();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const query = new URLSearchParams();
    for (const [name, value] of data) if (typeof value === "string") query.set(name, value);
    void download(`/transactions/statement?${query}`);
  }
  return <form className={styles.reportForm} action="/transactions/statement" onSubmit={submit} aria-busy={pending}>
    <p>Choose a posting period for your salary account statement. Dates use Lagos time.</p>
    <div className={styles.reportFields}>
      <label>Start date <input name="from" type="date" defaultValue={`${today.slice(0, 7)}-01`} min="2000-01-01" max={today} required /></label>
      <label>End date <input name="to" type="date" defaultValue={today} min="2000-01-01" max={today} required /></label>
      <label>File format <select name="format" defaultValue="csv"><option value="csv">CSV</option><option value="pdf">PDF</option></select></label>
    </div>
    <div className={styles.exportActions}>
      <Button type="submit" disabled={pending}>Download statement</Button>
      {pending ? <BrandLoader label="Preparing statement…" /> : message && <p role={failed ? "alert" : "status"}>{message}</p>}
    </div>
  </form>;
}

export function PersonalDataForm() {
  const { pending, message, failed, download } = useReportDownload();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const currentPassword = new FormData(event.currentTarget).get("currentPassword");
    if (typeof currentPassword === "string") {
      event.currentTarget.reset();
      void download("/salary-account/data-export", { input: { currentPassword } });
    }
  }
  return <form className={styles.reportForm} method="post" action="/salary-account/data-export" onSubmit={submit} aria-busy={pending}>
    <p>Enter your current password to download a JSON copy of your PaySplit account data.</p>
    <div className={styles.reportFields}>
      <label>Current password <input name="currentPassword" type="password" required maxLength={72} autoComplete="current-password" /></label>
    </div>
    <div className={styles.exportActions}>
      <Button type="submit" disabled={pending}>Download my data</Button>
      {pending ? <BrandLoader label="Preparing your data…" /> : message && <p role={failed ? "alert" : "status"}>{message}</p>}
    </div>
  </form>;
}
