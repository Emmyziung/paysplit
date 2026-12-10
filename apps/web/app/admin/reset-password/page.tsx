import Link from "next/link";
import { AdminRecoveryForm } from "../../../features/admin/admin-forms";
import { AdminAuthCard, textLink } from "../../../features/admin/admin-views";
import { adminCookie } from "../../../lib/server/admin-api";

export const metadata = { title: "Reset admin password", robots: { index: false, follow: false } };

export default async function AdminResetPassword() {
  return <AdminAuthCard title="Reset admin password">
    {await adminCookie("recovery") ? <AdminRecoveryForm reset /> : <Link className={textLink} href="/admin/forgot-password">Request a new reset link</Link>}
  </AdminAuthCard>;
}
