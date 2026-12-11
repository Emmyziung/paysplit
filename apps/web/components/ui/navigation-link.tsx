"use client";

import Link, { useLinkStatus } from "next/link";
import { type ComponentProps, useRef } from "react";
import styles from "./navigation-progress.module.css";

function PendingNavigation({ page }: { page?: "dashboard" }) {
  const { pending } = useLinkStatus();
  return pending ? <span hidden data-navigation-pending={page ?? ""} /> : null;
}

export function NavigationLink({ children, className, ...props }: Omit<ComponentProps<typeof Link>, "ref" | "onNavigate">) {
  const link = useRef<HTMLAnchorElement>(null);
  const destination = typeof props.href === "string" ? props.href.split(/[?#]/, 1)[0] : props.href.pathname;
  return (
    <Link {...props} ref={link} className={className ? `${className} ${styles.link}` : styles.link}
      onNavigate={(event) => {
        const pending = document.querySelector<HTMLAnchorElement>("a:has(> [data-navigation-pending])");
        if (pending && pending.href === link.current?.href) event.preventDefault();
      }}>
      {children}<PendingNavigation page={destination === "/dashboard" ? "dashboard" : undefined} />
    </Link>
  );
}
