"use client";

import { RetryButton } from "../components/ui/retry-button";
import { ScreenState } from "../components/ui/screen-state";

export default function AppError({ retry }: { retry: () => void }) {
  return <ScreenState page back={{ href: "/", label: "Back to home" }}><RetryButton retry={retry} /></ScreenState>;
}
