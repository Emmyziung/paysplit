"use client";

import { useActionState } from "react";
import { BrandLoader } from "../../components/ui/brand-loader";
import { Button } from "../../components/ui/button";
import { saveNotificationPreferences } from "./actions";
import styles from "./notifications.module.css";

export function NotificationPreferencesForm({ optionalEmail }: { optionalEmail: boolean }) {
  const [result, action, pending] = useActionState(saveNotificationPreferences, { status: "idle" as const });
  return <form action={action} className={styles.preferences}>
    <label className={styles.preference}>
      <span><strong>Optional email updates</strong>
        <small>Salary updates, reminders, and split summaries. Security, verification, and transfer-problem alerts are always sent.</small>
      </span>
      <input type="checkbox" name="optionalEmail" value="enabled" defaultChecked={optionalEmail} />
    </label>
    <Button type="submit" variant="outline" disabled={pending}>{pending && <BrandLoader label="Saving preferences…" inline />}Save preferences</Button>
    {result.status === "saved" && <p role="status">Preferences saved.</p>}
    {result.status === "failed" && <p role="alert">Could not save preferences. Try again.</p>}
  </form>;
}
