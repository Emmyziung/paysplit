import Link from "next/link";

export function DestinationTabs({ current }: { current: "wallet" | "beneficiary" }) {
  return (
    <nav aria-label="Destinations" className="flex flex-wrap gap-2 rounded-xl bg-muted/50 p-1 text-sm">
      <Link href="/wallets" aria-current={current === "wallet" ? "page" : undefined}
        className="inline-flex min-h-10 items-center rounded-lg px-3 aria-[current=page]:bg-card aria-[current=page]:font-semibold">Wallets</Link>
      <Link href="/beneficiaries" aria-current={current === "beneficiary" ? "page" : undefined}
        className="inline-flex min-h-10 items-center rounded-lg px-3 aria-[current=page]:bg-card aria-[current=page]:font-semibold">Beneficiaries</Link>
    </nav>
  );
}
