# ADR 006 · Assessment admin access

Use `/admin` in the existing Next.js app with a separate opaque session cookie and the BFF-backed `/v1/admin` contract. Supabase verifies the password and authenticator factor. Express resolves permissions from a dedicated account record. Operator provisioning binds an independently verified Supabase identity to that record. A database guard keeps the identity exclusive to admin or customer access.

Admin sessions use the approved 15-minute idle and eight-hour absolute limits. A five-minute MFA challenge carries an encrypted provider proof within the API. The BFF receives the enrollment key only while setting up the authenticator. Authenticated admin sessions carry no provider credentials. Password recovery requires a verified recovery link and the enrolled authenticator, revokes existing admin sessions, and returns the operator to sign-in. Provider outages during password replacement retain the credential fence until a fresh recovery can establish the result.

When initial authenticator setup is interrupted, a new verified password sign-in replaces unverified TOTP enrollment. Once bound, the admin account requires its verified factor. [Supabase factor removal](https://supabase.com/docs/reference/javascript/auth-mfa-unenroll)

The assessment has inspection and pay-in permissions. The runtime role can maintain its session, profile, and audit records. The database operator manages the account and permission grants. Keep the existing provider decision for salary receipt matching. [Security](../controls/SECURITY.md) · [Pay-in decision](003-sandbox-provider-boundaries.md#admin-pay-in-fr-32)
