"use client";

import type { OnboardingView } from "@paysplit/contracts/onboarding";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { refreshVerification, startVerification } from "./onboarding-actions";

const startLabels = { start: "Start verification", resume: "Resume verification", retry: "Try verification again" } as const;

export function VerificationControls({ verification, returned }: {
  verification: OnboardingView["verification"];
  returned: boolean;
}) {
  const router = useRouter();
  const [launch, start, launching] = useActionState(startVerification, {});
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const action = verification.nextAction;
  const status = verification.status;
  const checking = verification.checking;

  useEffect(() => {
    const pending = checking || status === "pending_review" || (returned && status === "in_progress");
    if (!pending) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async (remaining: number) => {
      if (!active) return;
      try {
        const result = await refreshVerification();
        if (!active || result.status !== "ok") return;
        const next = result.verification;
        if (next.completed || next.status !== status || next.checking !== checking || next.nextAction !== action) router.refresh();
        if (remaining > 1 && (next.checking || next.status === "pending_review" || next.status === "in_progress")) {
          timer = setTimeout(() => void poll(remaining - 1), 7_000);
        }
      } catch {
        // Manual refresh remains available if this request does not complete.
      }
    };
    timer = setTimeout(() => void poll(5), returned ? 0 : 7_000);
    return () => { active = false; clearTimeout(timer); };
  }, [action, checking, returned, router, status]);

  async function refresh() {
    setRefreshing(true);
    setError("");
    try {
      const result = await refreshVerification();
      if (result.status === "ok") router.refresh();
      else setError("Could not check verification. Try again.");
    } catch {
      setError("Could not check verification. Try again.");
    } finally {
      setRefreshing(false);
    }
  }

  const canOpen = action === "start" || action === "resume" || action === "retry";
  const canRefresh = action === "refresh" || action === "resume" || status === "approved";
  return (
    <div className="mt-auto space-y-3 pt-6">
      {launch.error && <p role="alert" className="text-sm text-destructive">{launch.error}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {canOpen && (
        <form action={start}>
          <Button type="submit" disabled={launching} className="min-h-11 w-full rounded-xl text-xs sm:min-h-12 sm:text-sm">
            {launching && <BrandLoader label="Opening Didit…" inline />}{startLabels[action]}
          </Button>
        </form>
      )}
      {canRefresh && <Button type="button" variant="outline" className="text-xs sm:text-sm" onClick={() => void refresh()} disabled={refreshing}>
        {refreshing && <BrandLoader label="Checking verification…" inline />}Refresh verification status
      </Button>}
    </div>
  );
}
