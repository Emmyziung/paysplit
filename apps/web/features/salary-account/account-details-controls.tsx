"use client";

import Image from "next/image";
import { useState } from "react";

const buttonClass = "grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[#e6f3fc] focus-visible:outline-2 focus-visible:outline-ring";

export function AccountCopyControls({ accountId, details, numberOnly }: {
  accountId: string; details?: never; numberOnly?: never;
} | {
  accountId?: never; numberOnly?: boolean;
  details: { accountName: string; accountNumber: string; bankName: string };
}) {
  const [message, setMessage] = useState("");
  const text = details ? (numberOnly ? details.accountNumber : [details.accountName, details.accountNumber, details.bankName].join("\n")) : accountId;
  const item = details ? (numberOnly ? "account number" : "account details") : "account ID";
  const feedback = details ? (numberOnly ? "Account number copied." : "Account details copied.") : "Account ID copied.";
  const copyLabel = `Copy ${item}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(feedback);
    } catch {
      setMessage(`Select the ${item} to copy ${details && !numberOnly ? "them" : "it"}.`);
    }
  }

  async function share() {
    setMessage("");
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
    <div className="relative flex shrink-0">
      <button type="button" className={buttonClass} aria-label={copyLabel} title={copyLabel} onClick={copy}>
        <Image src="/brand/copy.svg" width={20} height={20} alt="" />
      </button>
      {details && !numberOnly && (
        <button type="button" className={buttonClass} aria-label="Share account details" title="Share account details" onClick={share}>
          <Image src="/brand/share.svg" width={20} height={20} alt="" />
        </button>
      )}
      <span role="status" className={message
        ? "pointer-events-none absolute end-0 top-full z-10 w-max max-w-48 rounded-lg border border-[#dbe5ee] bg-white px-2.5 py-1.5 text-xs text-muted-foreground shadow-sm"
        : "sr-only"}>{message}</span>
    </div>
  );
}
