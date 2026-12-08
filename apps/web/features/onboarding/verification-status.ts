import type { OnboardingView } from "@paysplit/contracts/onboarding";

const statuses: Record<OnboardingView["verification"]["status"], { title: string; detail: string }> = {
  not_started: { title: "Not started", detail: "Open Didit to verify your identity and complete the camera check." },
  in_progress: { title: "In progress", detail: "Resume the verification you started in Didit." },
  pending_review: { title: "Pending review", detail: "Didit is reviewing your verification. Check back for an update." },
  action_required: { title: "Action required", detail: "Open Didit to complete the requested checks or start a fresh attempt." },
  approved: { title: "Approved", detail: "Your identity and liveness checks passed." },
  rejected: { title: "Rejected", detail: "The checks did not pass. Review your information before trying again." },
  reverification_required: { title: "Re-verification required", detail: "Verify your identity again to restore eligible financial actions." },
};

export function verificationCopy(view: OnboardingView) {
  const verification = view.verification;
  const status = statuses[verification.status];
  if (verification.nextAction === "unavailable") {
    return { title: status.title, detail: "Verification is currently unavailable for this country." };
  }
  if (verification.checking) {
    return { title: "Checking verification", detail: "We’re checking the latest result from Didit." };
  }
  return status;
}
