"use client";

import { useState } from "react";
import { Button } from "../../components/ui/button";

export function AccountDetailsControls({ accountName, accountNumber, bankName }: {
  accountName: string; accountNumber: string; bankName: string;
}) {
  const [message, setMessage] = useState("");
  const text = [accountName, accountNumber, bankName].join("\n");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Account details copied.");
    } catch {
      setMessage("Select the account details above to copy them.");
    }
  }
  async function share() {
    if (!navigator.share) {
      await copy();
      return;
    }
    try {
      await navigator.share({ title: "PaySplit salary account", text });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) await copy();
    }
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={copy}>Copy account details</Button>
        <Button type="button" variant="outline" onClick={share}>Share account details</Button>
      </div>
      <p role="status" className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}
