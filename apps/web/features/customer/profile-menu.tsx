"use client";

import { salaryAccountDetails } from "@paysplit/contracts/salary-account";
import Image from "next/image";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { useEffect, useId, useRef, useState } from "react";
import type { z } from "zod";
import { SkeletonText } from "../../components/ui/skeleton-text";
import { AccountCopyControls } from "../salary-account/account-details-controls";
import { CustomerDialog } from "./customer-dialog";
import styles from "./customer-shell.module.css";
import { SignOutButton } from "./sign-out-button";

type AccountDetails = z.infer<typeof salaryAccountDetails>;
type Details = { status: "loading" | "unavailable" | "restricted" } | { status: "ready"; value: AccountDetails };

export function ProfileMenu({ name, shortName, initials }: { name: string; shortName: string; initials: string }) {
  const popoverId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState<Details>({ status: "loading" });
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/salary-account/header-details", { cache: "no-store", signal: controller.signal });
        if (response.status === 403 || response.status === 404) {
          if (!controller.signal.aborted) setDetails({ status: "restricted" });
          return;
        }
        const parsed = response.ok ? salaryAccountDetails.safeParse(await response.json()) : undefined;
        if (!controller.signal.aborted) setDetails(parsed?.success ? { status: "ready", value: parsed.data } : { status: "unavailable" });
      } catch {
        if (!controller.signal.aborted) setDetails({ status: "unavailable" });
      }
    }
    void load();
    return () => controller.abort();
  }, [open]);

  function dismissConfirmation() {
    setConfirming(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  return <>
    <button type="button" ref={trigger} popoverTarget={popoverId} aria-label="Open profile"
      aria-expanded={open} aria-controls={popoverId} className={styles.profileTrigger}>
      <span className={styles.avatar} aria-hidden="true">{initials}</span><span className={styles.profileName}>{shortName}</span>
    </button>
    <section id={popoverId} ref={popover} popover="auto" aria-label="Account profile" className={styles.profilePopover}
      onToggle={(event) => {
        const visible = event.currentTarget.matches(":popover-open");
        setDetails({ status: "loading" });
        setOpen(visible);
        if (visible) event.currentTarget.querySelector<HTMLButtonElement>('button[aria-label="Close profile"]')?.focus();
      }}>
      <div className={styles.profilePopoverHeading}>
        <span className={styles.avatar} aria-hidden="true">{initials}</span><strong>{name}</strong>
        <button type="button" popoverTarget={popoverId} popoverTargetAction="hide" aria-label="Close profile" className={styles.headerIcon}>
          <Image src="/brand/close.svg" alt="" width={18} height={18} />
        </button>
      </div>
      <div className={styles.profileDetails} aria-busy={details.status === "loading" || undefined}>
        {details.status === "ready" ? <dl>
          <div className={styles.accountNumberRow}>
            <div><dt>Account number</dt><dd>{details.value.accountNumber}</dd></div>
            <AccountCopyControls details={details.value} numberOnly />
          </div>
          <div><dt>Account name</dt><dd>{details.value.accountName}</dd></div>
          <div><dt>Bank name</dt><dd>{details.value.bankName}</dd></div>
        </dl> : details.status === "loading" ? <>
          <p role="status" className="sr-only">Loading account details…</p>
          <dl>
            <div className={styles.accountNumberRow}>
              <div><dt>Account number</dt><dd><SkeletonText width={10} /></dd></div>
              <span className="grid size-11 shrink-0 place-items-center" aria-hidden="true">
                <Image src="/brand/copy.svg" width={20} height={20} alt="" />
              </span>
            </div>
            <div><dt>Account name</dt><dd><SkeletonText width={19} /></dd></div>
            <div><dt>Bank name</dt><dd><SkeletonText width={14} /></dd></div>
          </dl>
        </> : <p className={styles.profileDetailsMessage} role="status">{details.status === "restricted"
          ? "View Profile & Settings for your salary account status."
          : "Account details are temporarily unavailable."}</p>}
      </div>
      <div className={styles.profileActions}>
        <button type="button" className={styles.profileSecondary} onClick={() => {
          popover.current?.hidePopover();
          setConfirming(true);
        }}>Log out</button>
        <Link className={`primary-action ${styles.profilePrimary}`} href="/salary-account" onClick={() => popover.current?.hidePopover()}>View Profile</Link>
      </div>
    </section>
    {confirming && <CustomerDialog title="Sign out of PaySplit?" onDismiss={dismissConfirmation}>
      <p>Sign in again to access your account.</p>
      <div className={styles.signOutActions}>
        <button type="button" onClick={dismissConfirmation} className={styles.profileSecondary}>Cancel</button>
        <SignOutButton />
      </div>
    </CustomerDialog>}
  </>;
}
