import { AdminRecoveryForm } from "../../../features/admin/admin-forms";
import { AdminAuthCard } from "../../../features/admin/admin-views";

export const metadata = { title: "Forgot admin password", robots: { index: false, follow: false } };

export default function AdminForgotPassword() {
  return <AdminAuthCard title="Forgot admin password"><AdminRecoveryForm /></AdminAuthCard>;
}
