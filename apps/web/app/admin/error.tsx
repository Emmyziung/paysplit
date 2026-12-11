"use client";

import { RetryButton } from "../../components/ui/retry-button";
import { ScreenState } from "../../components/ui/screen-state";

export default function AdminError({ retry }: { retry: () => void }) {
  return <ScreenState page description="We couldn’t load admin data. Please try again."
    back={{ href: "/admin", label: "Back to admin" }}><RetryButton retry={retry} /></ScreenState>;
}
