import { resourceId } from "@paysplit/contracts/destinations";
import type { Metadata } from "next";
import { NavigationLink as Link } from "../../../components/ui/navigation-link";
import { redirect } from "next/navigation";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import listStyles from "../../../components/ui/list-viewport.module.css";
import { ChangePasswordForm } from "../../../features/auth/change-password-form";
import { ClosureForm } from "../../../features/customer/closure-form";
import { CustomerDialog } from "../../../features/customer/customer-dialog";
import { AccountUnavailable, CustomerShell } from "../../../features/customer/customer-shell";
import { NotificationPreferencesForm } from "../../../features/notifications/preferences-form";
import { PhoneForm } from "../../../features/onboarding/phone-form";
import { verificationCopy } from "../../../features/onboarding/verification-status";
import { AccountCopyControls } from "../../../features/salary-account/account-details-controls";
import { DepositActivity } from "../../../features/salary-account/deposit-activity";
import { DeleteEmployerForm, RetrySalaryAccount } from "../../../features/salary-account/salary-forms";
import { SalaryIncomeForm } from "../../../features/salary-account/salary-income-form";
import { formatSalaryDate, formatSalaryMonth } from "../../../features/salary-account/salary-summary";
import { PersonalDataForm } from "../../../features/transactions/report-downloads";
import { notificationsApi } from "../../../lib/server/notifications-api";
import { closureApi } from "../../../lib/server/closure-api";
import { onboardingApi } from "../../../lib/server/onboarding-api";
import { requireCustomer } from "../../../lib/server/require-customer";
import { salaryAccountApi } from "../../../lib/server/salary-account-api";
import styles from "./profile.module.css";

export const metadata: Metadata = { title: "Profile & Settings" };

const countries = new Intl.DisplayNames(["en-NG"], { type: "region" });
const memberSince = new Intl.DateTimeFormat("en-NG", { month: "long", year: "numeric", timeZone: "Africa/Lagos" });

const fallbackField = "—";
const closureReasons = {
  funds: "Clear the balance in every account and Wallet before closing. General withdrawals and Wallet returns are unavailable in this assessment.",
  money_pending: "Wait for pending deposits, splits or transfers to resolve before closing.",
  provisioning_pending: "The salary account setup is unresolved. Closure is unavailable while PaySplit checks the provider state.",
  assigned_account: "Closure for assigned salary accounts is unavailable while PaySplit verifies that Paystack can stop payments to the old number.",
  provider: "PaySplit could not confirm that the salary account can no longer receive payments. Your closure needs review.",
};
function ProfileField({ id, label, value }: { id: string; label: string; value?: string | null }) {
  return (
    <div className={styles.field}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} readOnly value={value || fallbackField} className={styles.readOnly} />
    </div>
  );
}

export default async function SalaryAccountPage({ searchParams }: {
  searchParams: Promise<{ after?: string; action?: string }>;
}) {
  const query = await searchParams;
  const customer = await requireCustomer({ allowSalaryReview: query.action === "close-account" });
  if (!customer) return <AccountUnavailable />;
  const cursor = resourceId.safeParse(query.after).data;
  const [result, profile, preferences] = await Promise.all([salaryAccountApi.overview(cursor), onboardingApi.overview(), notificationsApi.preferences()]);
  if (result.status === "signed-out" || profile.status === "signed-out") redirect("/sign-in");
  if (result.status === "not-found" && cursor) redirect("/salary-account#confirmed-deposits");
  if (result.status !== "ok" || profile.status !== "ok") return <AccountUnavailable />;
  const view = result.value;
  const { country, phone } = profile.value.profile;
  const verification = verificationCopy(profile.value);
  const name = [customer.firstName, customer.lastName].filter(Boolean).join(" ") || "Your profile";
  const hasEmployer = Boolean(view.preferences.employerName || view.savedPayerBankName);

  const details = view.status === "active" ? await salaryAccountApi.details() : undefined;
  const closure = query.action === "close-account" ? await closureApi.status() : undefined;
  if (details?.status === "signed-out") redirect("/sign-in");

  return (
    <CustomerShell page="dashboard">
      <header className={styles.pageHeading}>
        <h1>Profile &amp; Settings</h1>
        <nav aria-label="Breadcrumb">
          <Link href="/dashboard" className="text-link">Dashboard</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Profile &amp; Settings</span>
        </nav>
      </header>
      <div className={styles.profile}>
        <aside className={styles.overview} aria-label="Account overview">
          <section className={styles.identity} aria-label="Profile overview">
            <div className={styles.identityName}>
              <span className={styles.avatar} aria-hidden="true" />
              <h2>{name}</h2>
              <AccountCopyControls accountId={customer.id} />
            </div>
            <dl className={styles.identityDetails}>
              <div><dt>Account ID</dt><dd>{customer.id}</dd></div>
              {profile.value.memberSince && <div>
                <dt>Member since</dt>
                <dd><time dateTime={profile.value.memberSince}>{memberSince.format(new Date(profile.value.memberSince))}</time></dd>
              </div>}
            </dl>
          </section>
          <div className={styles.group}>
            <section id="account-details" aria-labelledby="account-details-heading">
              <div className={styles.accountDetailsHeading}>
                <h2 id="account-details-heading">Account Details</h2>
                {details?.status === "ok" && <AccountCopyControls details={details.value} />}
              </div>
              <div className={`${styles.card} ${styles.accountDetailsCard}`}>
                {details?.status === "ok" ? (
                  <dl className={styles.bankDetails}>
                    <div><dt>Account Number</dt><dd className={styles.accountNumber}>{details.value.accountNumber}</dd></div>
                    <div><dt>Account Name</dt><dd>{details.value.accountName}</dd></div>
                    <div><dt>Bank Name</dt><dd>{details.value.bankName}</dd></div>
                  </dl>
                ) : <div className={`${styles.accountDetailsMessage} grid gap-3 text-sm`}>
                  {view.status === "restricted" && (profile.value.verification.completed
                    ? <p>Salary account access is currently unavailable.</p>
                    : <p>Complete verification to set up your salary account. <Link href="/onboarding" className="text-link underline">Complete onboarding</Link></p>)}
                  {view.status === "active" && <p role="alert">Account details are temporarily unavailable.</p>}
                  {view.status === "unavailable" && <p role="alert">Salary account setup is temporarily unavailable.</p>}
                  {view.status === "pending" && <p role="status">We’re setting up your salary account. <Link href="/salary-account" prefetch={false} className="text-link underline">Check again</Link></p>}
                  {view.status === "failed" && <><p>We couldn’t finish setting up your salary account.</p><RetrySalaryAccount /></>}
                </div>}
              </div>
            </section>
            <section id="confirmed-deposits" aria-labelledby="confirmed-deposits-heading">
              <h2 id="confirmed-deposits-heading">Confirmed deposits</h2>
              <div className={`${styles.depositCollection} ${listStyles.viewport}`}><DepositActivity deposits={view.deposits} /></div>
              {view.nextCursor && <Link className={styles.more} href={`/salary-account?after=${view.nextCursor}#confirmed-deposits`}>More deposits <span aria-hidden="true">→</span></Link>}
              {cursor && <Link className={styles.more} href="/salary-account#confirmed-deposits">Latest deposits</Link>}
            </section>
          </div>
        </aside>

        <div className={styles.group}>
          <section aria-labelledby="personal-details-heading">
            <h2 id="personal-details-heading">Personal details</h2>
            <div className={styles.card}>
              <div className={styles.personalFields}>
                <ProfileField id="settings-first-name" label="First name" value={customer.firstName} />
                <ProfileField id="settings-last-name" label="Last name" value={customer.lastName} />
                <ProfileField id="settings-email" label="Email address" value={profile.value.email} />
                <ProfileField id="settings-phone-display" label="Phone Number" value={phone} />
                <ProfileField id="settings-country" label="Country" value={country ? countries.of(country) : null} />
              </div>
              <div className={styles.fieldActions}>
                {country && <Link className="text-link" href="/salary-account?action=phone">Edit phone number</Link>}
                {!profile.value.verification.completed && <Link className="text-link" href="/onboarding?edit=1">Edit profile</Link>}
              </div>
            </div>
          </section>
          <section id="verification" aria-labelledby="verification-heading">
            <h2 id="verification-heading">Identity verification</h2>
            <div className={styles.card}>
              <p className="font-medium">{verification.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{verification.detail}</p>
              {!profile.value.verification.completed && <Link className="mt-2 inline-block text-link" href="/onboarding">Continue verification</Link>}
            </div>
          </section>
          <section id="salary-income" aria-labelledby="salary-income-heading">
            <h2 id="salary-income-heading">Salary Income Source</h2>
            <div className={styles.card}>
              <SalaryIncomeForm preferences={view.preferences} hasEmployer={hasEmployer} />
              {view.awaitingDate && <p className="mt-3 text-sm text-muted-foreground">
                Awaiting salary expected on <time dateTime={view.awaitingDate}>{formatSalaryDate(view.awaitingDate)}</time>.
              </p>}
              {view.noSplitMonth && <p className="mt-3 text-sm text-muted-foreground">No split for {formatSalaryMonth(view.noSplitMonth)}.</p>}
            </div>
          </section>
          <section aria-labelledby="notifications-heading">
            <h2 id="notifications-heading">Notifications</h2>
            <div className={styles.card}>
              {preferences.status === "ok" ? <NotificationPreferencesForm optionalEmail={preferences.value.optionalEmail} />
                : <p role="status">Notification preferences are temporarily unavailable.</p>}
              <Link href="/notifications" className="mt-3 inline-block text-link" prefetch={false}>View notifications</Link>
            </div>
          </section>
          <section id="security" aria-labelledby="security-heading">
            <h2 id="security-heading">Security</h2>
            <div className={`${styles.card} ${styles.password}`}>
              <p>Password</p>
              <Link className={styles.changePassword} href="/salary-account?action=password">Change password</Link>
            </div>
          </section>
          <section aria-labelledby="account-data-heading">
            <h2 id="account-data-heading">Your data</h2>
            <div className={styles.card}><Link className="text-link" href="/salary-account?action=data-export">Download my data</Link></div>
          </section>
          <section aria-labelledby="close-account-heading">
            <h2 id="close-account-heading">Account closure</h2>
            <div className={styles.card}><Link className="text-link" href="/salary-account?action=close-account">Close account</Link></div>
          </section>
        </div>
      </div>
      {query.action === "password" && (
        <CustomerDialog title="Change password" closeHref="/salary-account"><ChangePasswordForm /></CustomerDialog>
      )}
      {query.action === "data-export" && (
        <CustomerDialog title="Download my data" closeHref="/salary-account"><PersonalDataForm /></CustomerDialog>
      )}
      {closure && <CustomerDialog title="Close your account" closeHref="/salary-account">
        <div className="grid gap-4 text-sm">
          <p>Closing your PaySplit account signs you out on every device and ends your account access. Download your statements and personal data first.</p>
          {closure.status === "ok" && closure.value.status === "blocked" ? <p role="status">{closureReasons[closure.value.reason]}</p>
            : closure.status === "ok" && closure.value.status === "needs_review" ? <p role="status">{closureReasons[closure.value.reason]}</p>
              : closure.status === "ok" && closure.value.status === "pending" ? <p role="status">
                Closure is in progress. Stop using your salary account details. PaySplit will sign you out after the provider and balance checks finish.
              </p> : closure.status === "ok" && closure.value.status === "ready" ? <ClosureForm />
                : <p role="alert">Account closure is temporarily unavailable.</p>}
        </div>
      </CustomerDialog>}
      {query.action === "phone" && country && (
        <CustomerDialog title="Edit phone number" closeHref="/salary-account"><PhoneForm phone={phone} /></CustomerDialog>
      )}
      {query.action === "employer" && hasEmployer && (
        <CustomerDialog title="Delete employer?" closeHref="/salary-account"><DeleteEmployerForm /></CustomerDialog>
      )}
    </CustomerShell>
  );
}
