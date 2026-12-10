import { AdminSignInForm } from "../../../features/admin/admin-forms";
import { AdminAuthCard } from "../../../features/admin/admin-views";

export const metadata = { title: "Admin sign in", robots: { index: false, follow: false } };

export default async function AdminSignIn({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const { result } = await searchParams;
  return <AdminAuthCard title="Admin sign in">
    {result === "password-reset" && <p role="status" className="text-sm text-emerald-800">Password updated. Sign in with your new password.</p>}
    <AdminSignInForm />
  </AdminAuthCard>;
}
