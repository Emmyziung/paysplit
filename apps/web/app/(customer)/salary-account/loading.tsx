import { FieldSkeleton } from "../../../components/ui/field-skeleton";
import listStyles from "../../../components/ui/list-viewport.module.css";
import { NavigationLink as Link } from "../../../components/ui/navigation-link";
import { SkeletonText } from "../../../components/ui/skeleton-text";
import { CustomerShellSkeleton } from "../../../features/customer/customer-shell";
import { DepositActivity } from "../../../features/salary-account/deposit-activity";
import styles from "./profile.module.css";

const settingsFields = ["First name", "Last name", "Email address", "Phone Number", "Country"];
const fieldBox = "min-h-[60px] rounded-xl border border-[#cbd5e1] bg-white";
const salaryFieldBox = "min-h-[60px] rounded-xl bg-field";

export default function LoadingSalaryAccount() {
  return <CustomerShellSkeleton page="dashboard">
    <header className={styles.pageHeading}>
      <h1>Profile &amp; Settings</h1>
      <nav aria-label="Breadcrumb"><Link href="/dashboard" className="text-link">Dashboard</Link><span aria-hidden="true">/</span>
        <span aria-current="page">Profile &amp; Settings</span></nav>
    </header>
    <p role="status" className="sr-only">Loading Profile &amp; Settings…</p>
    <div className={styles.profile} aria-busy="true">
      <aside className={styles.overview} aria-label="Account overview">
        <section className={styles.identity} aria-label="Profile overview">
          <div className={styles.identityName}><span className={styles.avatar} aria-hidden="true" /><h2><SkeletonText width={12} /></h2></div>
          <dl className={styles.identityDetails}>
            <div><dt>Account ID</dt><dd><SkeletonText width={24} /></dd></div>
            <div><dt>Member since</dt><dd><SkeletonText width={11} /></dd></div>
          </dl>
        </section>
        <div className={styles.group}>
          <section>
            <div className={styles.accountDetailsHeading}><h2>Account Details</h2></div>
            <div className={`${styles.card} ${styles.accountDetailsCard}`}>
              <dl className={styles.bankDetails}>
                <div><dt>Account Number</dt><dd className={styles.accountNumber}><SkeletonText width={10} /></dd></div>
                <div><dt>Account Name</dt><dd><SkeletonText width={18} /></dd></div>
                <div><dt>Bank Name</dt><dd><SkeletonText width={14} /></dd></div>
              </dl>
            </div>
          </section>
          <section>
            <h2>Confirmed deposits</h2>
            <div className={`${styles.depositCollection} ${listStyles.viewport}`}>
              <div className={listStyles.placeholder}><DepositActivity deposits={[]} pendingCount={4} /></div>
            </div>
          </section>
        </div>
      </aside>
      <div className={styles.group}>
        <section><h2>Personal details</h2><div className={styles.card}>
          <div className={styles.personalFields}>
            {settingsFields.map((label) => <FieldSkeleton key={label} label={label} boxClass={fieldBox} />)}
          </div>
        </div></section>
        <section><h2>Identity verification</h2><div className={styles.card}>
          <p><SkeletonText width={20} /></p><p className="mt-1 text-sm"><SkeletonText width={53} /></p>
        </div></section>
        <section><h2>Salary Income Source</h2><div className={`${styles.card} grid gap-3`}>
          <FieldSkeleton label="Employer" boxClass={salaryFieldBox} />
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
            <FieldSkeleton label="Monthly Salary Amount" boxClass={salaryFieldBox} width={9} />
            <FieldSkeleton label="Expected Payday Day of Month" boxClass={salaryFieldBox} width={12} />
          </div>
          <span className="primary-action inline-flex min-h-11 min-w-27 items-center justify-center justify-self-end rounded-lg px-4">Save</span>
        </div></section>
        <section><h2>Notifications</h2><div className={styles.card}>
          <p>Optional email notifications</p>
          <Link href="/notifications" className="mt-3 inline-block text-link" prefetch={false}>View notifications</Link>
        </div></section>
        <section><h2>Security</h2><div className={`${styles.card} ${styles.password}`}>
          <p>Password</p><Link className={styles.changePassword} href="/salary-account?action=password">Change password</Link>
        </div></section>
        <section><h2>Your data</h2><div className={styles.card}><Link className="text-link" href="/salary-account?action=data-export">Download my data</Link></div></section>
        <section><h2>Account closure</h2><div className={styles.card}><Link className="text-link" href="/salary-account?action=close-account">Close account</Link></div></section>
      </div>
    </div>
  </CustomerShellSkeleton>;
}
