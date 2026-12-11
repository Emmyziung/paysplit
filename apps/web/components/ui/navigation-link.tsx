"use client";

import Link, { useLinkStatus } from "next/link";
import { type ComponentProps, useRef } from "react";

function PendingNavigation() {
  const { pending } = useLinkStatus();
  return pending ? <span hidden data-navigation-pending="" /> : null;
}

export function NavigationLink({ children, className, ...props }: Omit<ComponentProps<typeof Link>, "ref" | "onNavigate">) {
  const link = useRef<HTMLAnchorElement>(null);
  return (
    <Link {...props} ref={link} className={className}
      onNavigate={(event) => {
        const pending = document.querySelector<HTMLAnchorElement>("a:has(> [data-navigation-pending])");
        if (pending && pending.href === link.current?.href) event.preventDefault();
      }}>
      {children}<PendingNavigation />
    </Link>
  );
}
