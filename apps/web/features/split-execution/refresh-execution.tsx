"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";

export function RefreshExecution() {
  const router = useRouter();
  const [pending, refresh] = useTransition();
  useEffect(() => {
    let checks = 0;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh(() => router.refresh());
      if (++checks >= 12) window.clearInterval(interval);
    }, 10_000);
    return () => window.clearInterval(interval);
  }, [router]);

  return (
    <Button type="button" variant="outline" className="w-fit" disabled={pending} onClick={() => refresh(() => router.refresh())}>
      {pending && <BrandLoader label="Checking status…" inline />}Refresh status
    </Button>
  );
}
