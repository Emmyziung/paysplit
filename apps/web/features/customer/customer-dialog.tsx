"use client";

import Image from "next/image";
import { NavigationLink as Link } from "../../components/ui/navigation-link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, type ReactNode } from "react";
import styles from "./customer-dialog.module.css";

export function CustomerDialog({ title, closeHref, onDismiss, children, closeLabel = "Close", illustration }: {
  title: string; closeHref?: string; onDismiss?: () => void; children: ReactNode; closeLabel?: string; illustration?: ReactNode;
}) {
  const router = useRouter();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const overflow = document.body.style.overflow;
    element.showModal();
    heading.current?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      element.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={id} onCancel={(event) => {
      event.preventDefault();
      if (closeHref) router.push(closeHref);
      onDismiss?.();
    }}>
      <header className={styles.header}>
        {illustration}
        <h2 id={id} ref={heading} tabIndex={-1}>{title}</h2>
        {closeHref && <Link href={closeHref} className={styles.close} aria-label={closeLabel}>
          <Image src="/brand/close.svg" alt="" width={20} height={20} />
        </Link>}
        {!closeHref && onDismiss && <button type="button" onClick={onDismiss} className={styles.close} aria-label={closeLabel}>
          <Image src="/brand/close.svg" alt="" width={20} height={20} />
        </button>}
      </header>
      <div className={styles.content}>{children}</div>
    </dialog>
  );
}
