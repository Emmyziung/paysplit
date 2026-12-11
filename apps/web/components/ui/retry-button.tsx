"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { BrandLoader } from "./brand-loader";
import { Button } from "./button";

export function RetryButton({ retry }: { retry?: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button type="button" className="min-h-11 bg-link text-white hover:bg-[#064e7d]" disabled={pending}
      onClick={() => startTransition(() => retry ? retry() : router.refresh())}>
      {pending && <BrandLoader label="Retrying…" inline />}Try again
    </Button>
  );
}
