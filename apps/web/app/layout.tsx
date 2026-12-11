import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import { AuthHistoryGuard } from "../features/auth/auth-history-guard";
import "./globals.css";

export const metadata: Metadata = { title: { default: "PaySplit", template: "%s | PaySplit" } };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><AuthHistoryGuard />{children}</body></html>;
}
