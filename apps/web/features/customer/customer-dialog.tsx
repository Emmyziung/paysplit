"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, type ReactNode } from "react";
import styles from "./customer-dialog.module.css";

export function CustomerDialog({ title, closeHref, children, closeLabel = "Close" }: {
  title: string; closeHref: string; children: ReactNode; closeLabel?: string;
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
      router.push(closeHref);
    }}>
      <header className={styles.header}>
        <h2 id={id} ref={heading} tabIndex={-1}>{title}</h2>
        <Link href={closeHref} className={styles.close} aria-label={closeLabel}>
          <Image src="/brand/close.svg" alt="" width={20} height={20} />
        </Link>
      </header>
      <div className={styles.content}>{children}</div>
    </dialog>
  );
}
