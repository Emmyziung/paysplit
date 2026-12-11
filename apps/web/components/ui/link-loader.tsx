"use client";

import { useLinkStatus } from "next/link";
import { BrandLoader } from "./brand-loader";

export function LinkLoader({ label }: { label: string }) {
  const { pending } = useLinkStatus();
  return pending ? <BrandLoader label={label} inline /> : null;
}
