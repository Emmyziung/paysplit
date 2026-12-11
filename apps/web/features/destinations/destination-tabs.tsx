import { NavigationLink as Link } from "../../components/ui/navigation-link";

export function DestinationTabs({ current }: { current: "wallet" | "beneficiary" }) {
  return (
    <nav aria-label="Destinations" className="flex flex-wrap gap-1 rounded-xl bg-[#f6f7f8] p-1 text-sm">
      <Link href="/wallets" aria-current={current === "wallet" ? "page" : undefined}
        className="inline-flex min-h-9 items-center rounded-lg px-3 aria-[current=page]:bg-[#e7e9ed] aria-[current=page]:font-medium">Wallets</Link>
      <Link href="/beneficiaries" aria-current={current === "beneficiary" ? "page" : undefined}
        className="inline-flex min-h-9 items-center rounded-lg px-3 aria-[current=page]:bg-[#e7e9ed] aria-[current=page]:font-medium">Beneficiaries</Link>
    </nav>
  );
}
