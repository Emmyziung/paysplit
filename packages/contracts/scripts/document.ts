import type { ZodType } from "zod";
import { createDocument } from "zod-openapi";
import {
  authHeaders, authPaths, confirmInput, emailAccepted, emailInput, issuedSession, problemDetails,
  changePasswordInput, recoveryInput, registerInput, sessionSummary, signInInput,
} from "../src/auth.ts";
import { onboardingPaths, onboardingView, profileInput, verificationStart } from "../src/onboarding.ts";
import {
  archiveDestination, bankChangeReview, bankList, confirmReview, createDestination, destinationList, destinationParams,
  destinationPaths, destinationQuery, destinationView, editDestination, lookupAccount, lookupView, reviewBankChange,
} from "../src/destinations.ts";
import {
  createSplitRule, editSplitRule, reviewSplitRule, revisionInput, splitRuleForecast, splitRuleList, splitRuleParams, splitRulePaths,
  splitRuleQuery, splitRuleReview, splitRuleView,
} from "../src/split-rules.ts";

import {
  salaryAccountDetails, salaryAccountView, salaryDepositParams, salaryDepositReview, salaryOverviewQuery, salaryPaths,
  salaryPreferences,
} from "../src/salary-account.ts";

import { listPage } from "../src/destinations.ts";
import {
  executionDashboard, executionDashboardQuery, executionHistory, executionParams, executionPaths, executionQuery, executionReceipts,
  executionResult, executionReview, runNowConfirmation, runNowInput,
} from "../src/split-execution.ts";

import { personalDataInput, statementQuery, transactionPage, transactionParams, transactionPaths, transactionQuery, transactionView } from "../src/transactions.ts";
import { notification, notificationPage, notificationParams, notificationPaths, notificationPreferences, notificationQuery, notificationSummary } from "../src/notifications.ts";
import { customerClosureInput, customerClosurePath, customerClosureView } from "../src/customer-settings.ts";
import { adminCustomerDetail, adminCustomerQuery, adminCustomers, adminIdParams, adminMfaChallenge, adminMfaInput, adminOverview,
  adminPageQuery, adminPasswordInput, adminPaths, adminPayInConfirmation, adminPayInDetail, adminPayInHandoff, adminPayInInput,
  adminPayInReview, adminPayInRuns, adminProfile, adminProfileInput, adminRecoveryInput, adminSalaryReceipt, adminSalaryTransactions,
  adminSession, adminSessionHeader, adminTransactionQuery, issuedAdminSession } from "../src/admin.ts";

const security = [{ bff: [] }];
const sessionSecurity = [{ bff: [], customerSession: [] }];
const adminSecurity = [{ bff: [], adminSession: [] }];
const empty = { description: "Completed" };
const problemSchema = problemDetails.meta({ id: "ProblemDetails" });
const emailAddressSchema = emailInput.meta({ id: "EmailAddress" });
const emailAcceptedSchema = emailAccepted.meta({ id: "EmailAccepted" });
const problem = (description: string) => ({
  description,
  content: { "application/problem+json": { schema: problemSchema } },
});
const json = (schema: ZodType, description = "Completed") => ({
  description,
  content: { "application/json": { schema } },
});
const unauthorized = problem("The BFF or customer credential is missing or invalid");
const unavailable = problem("Account access is temporarily unavailable");
const onboardingResponses = {
  401: unauthorized,
  429: { ...problem("Too many attempts"), headers: { "Retry-After": { schema: { type: "integer" } } } },
  503: problem("Onboarding is temporarily unavailable"),
};
const overview = json(onboardingView.meta({ id: "OnboardingView" }));

function post(operationId: string, schema: ZodType, status: number, result: typeof empty) {
  const clientIp = {
    name: authHeaders.clientIp, in: "header" as const, required: true,
    description: "Client IP supplied by the authenticated BFF for throttling",
    schema: { type: "string" as const },
  };
  const previousSession = {
    name: authHeaders.session, in: "header" as const, required: false,
    description: "Existing PaySplit session to revoke after successful sign-in",
    schema: { type: "string" as const, pattern: "^[A-Za-z0-9_-]{43}$" },
  };
  return {
    operationId,
    security,
    parameters: operationId === "signIn" ? [clientIp, previousSession] : [clientIp],
    requestBody: { required: true, content: { "application/json": { schema } } },
    responses: {
      [status]: result,
      400: problem("Malformed request"),
      401: unauthorized,
      413: problem("Request body exceeds the limit"),
      415: problem("JSON content is required"),
      422: problem("Invalid fields or invalid, expired, or already used email proof"),
      429: { ...problem("Too many attempts"), headers: { "Retry-After": { schema: { type: "integer" } } } },
      503: unavailable,
    },
  };
}

function configurationOperation(
  operationId: string,
  { result, path, query, body, status = 200, throttled = false }: {
    result?: ZodType; path?: typeof destinationParams | typeof splitRuleParams | typeof salaryDepositParams | typeof executionParams | typeof transactionParams | typeof notificationParams | typeof adminIdParams;
    query?: typeof destinationQuery | typeof splitRuleQuery | typeof listPage | typeof executionQuery | typeof salaryOverviewQuery | typeof executionDashboardQuery | typeof transactionQuery | typeof statementQuery | typeof notificationQuery | typeof adminCustomerQuery | typeof adminTransactionQuery;
    body?: ZodType; status?: number; throttled?: boolean;
  },
) {
  return {
    operationId,
    security: sessionSecurity,
    requestParams: { ...(path ? { path } : {}), ...(query ? { query } : {}) },
    ...(throttled ? { parameters: [{
      name: authHeaders.clientIp, in: "header" as const, required: true,
      description: "Trusted client IP from the authenticated BFF",
      schema: { type: "string" as const },
    }] } : {}),
    ...(body ? { requestBody: { required: true, content: { "application/json": { schema: body } } } } : {}),
    responses: {
      [status]: result ? json(result) : empty,
      ...(body ? { 400: problem("Malformed request"), 413: problem("Request body exceeds the limit"),
        415: problem("JSON content is required") } : {}),
      401: unauthorized,
      403: problem("The required capability is unavailable"),
      404: problem("The requested resource is unavailable in this account"),
      409: problem("Conflicting instruction, stale revision, or invalidated review"),
      422: problem("Invalid fields, recipient, or active budget"),
      429: onboardingResponses[429],
      503: problem("Destination or rule service temporarily unavailable"),
    },
  };
}

function downloadOperation(operationId: string, parameters: Parameters<typeof configurationOperation>[1], formats: string[]) {
  const operation = configurationOperation(operationId, { ...parameters, throttled: true });
  return {
    ...operation,
    responses: {
      ...operation.responses,
      200: {
        description: "Authorized attachment",
        headers: {
          "Content-Disposition": { schema: { type: "string" as const } },
          "Cache-Control": { schema: { type: "string" as const, example: "private, no-store" } },
        },
        content: Object.fromEntries(formats.map((type) => [type, { schema: { type: "string" as const, format: "binary" } }])),
      },
    },
  };
}

function adminOperation(operationId: string, input: Parameters<typeof configurationOperation>[1]) {
  return { ...configurationOperation(operationId, input), security: adminSecurity };
}

const destination = destinationView.meta({ id: "Destination" });
const rule = splitRuleView.meta({ id: "SplitRule" });
const salary = salaryAccountView.meta({ id: "SalaryAccount" });

export const document = createDocument({
  openapi: "3.1.0",
  info: { title: "PaySplit BFF API", version: "1.0.0" },
  components: { securitySchemes: {
    bff: { type: "http", scheme: "bearer" },
    customerSession: { type: "apiKey", in: "header", name: authHeaders.session },
    adminSession: { type: "apiKey", in: "header", name: adminSessionHeader },
  } },
  paths: {
    [adminPaths.signIn]: { post: post("adminSignIn", signInInput, 200, json(adminMfaChallenge)) },
    [adminPaths.verifyMfa]: { post: post("adminVerifyMfa", adminMfaInput, 200, json(issuedAdminSession)) },
    [adminPaths.requestRecovery]: { post: post("adminRequestRecovery", emailAddressSchema, 200, json(emailAcceptedSchema)) },
    [adminPaths.completeRecovery]: { post: post("adminCompleteRecovery", adminRecoveryInput, 204, empty) },
    [adminPaths.session]: {
      get: { operationId: "adminReadSession", security: adminSecurity, responses: {
        200: json(adminSession), 401: problem("Admin credentials required"), 503: unavailable,
      } },
      delete: { operationId: "adminSignOut", security: adminSecurity, responses: {
        204: empty, 401: problem("Admin credentials required"), 503: unavailable,
      } },
    },
    [adminPaths.profile]: { put: { ...configurationOperation("adminUpdateProfile", { body: adminProfileInput, result: adminProfile }), security: adminSecurity } },
    [adminPaths.password]: { post: { ...post("adminChangePassword", adminPasswordInput, 204, empty), security: adminSecurity } },
    [adminPaths.overview]: { get: adminOperation("adminReadOverview", { result: adminOverview }) },
    [adminPaths.customers]: { get: adminOperation("adminListCustomers", { result: adminCustomers, query: adminCustomerQuery }) },
    [adminPaths.customer]: { get: adminOperation("adminReadCustomer", { result: adminCustomerDetail, path: adminIdParams }) },
    [adminPaths.transactions]: { get: adminOperation("adminListSalaryTransactions", { result: adminSalaryTransactions, query: adminTransactionQuery }) },
    [adminPaths.transaction]: { get: adminOperation("adminReadSalaryTransaction", { result: adminSalaryReceipt, path: adminIdParams }) },
    [adminPaths.runs]: { get: adminOperation("adminListPayInRuns", { result: adminPayInRuns, query: adminPageQuery }) },
    [adminPaths.run]: { get: adminOperation("adminReadPayInRun", { result: adminPayInDetail, path: adminIdParams }) },
    [adminPaths.review]: { post: adminOperation("adminReviewPayIn", { body: adminPayInInput, result: adminPayInReview, status: 201 }) },
    [adminPaths.confirm]: { post: adminOperation("adminConfirmPayIn", { body: adminPayInConfirmation, result: adminPayInHandoff, throttled: true }) },
    [authPaths.register]: { post: post("register", registerInput, 200, json(emailAcceptedSchema, "Request received")) },
    [authPaths.resend]: { post: post("resendConfirmation", emailAddressSchema, 200, json(emailAcceptedSchema, "Request received")) },
    [authPaths.confirm]: { post: post("confirmEmail", confirmInput, 204, empty) },
    [authPaths.signIn]: { post: post("signIn", signInInput, 200, json(issuedSession, "Session credential for the BFF")) },
    [authPaths.recoveryRequest]: { post: post("requestRecovery", emailAddressSchema, 200, json(emailAcceptedSchema, "Request received")) },
    [authPaths.recoveryComplete]: { post: post("completeRecovery", recoveryInput, 204, empty) },
    [authPaths.changePassword]: {
      post: {
        ...post("changePassword", changePasswordInput, 200, json(issuedSession, "Rotated session credential for the BFF")),
        security: sessionSecurity,
      },
    },
    [authPaths.session]: {
      get: { operationId: "readSession", security: sessionSecurity,
        responses: { 200: json(sessionSummary), 401: unauthorized, 503: unavailable } },
      delete: { operationId: "signOut", security: sessionSecurity,
        responses: { 204: empty, 401: unauthorized, 503: unavailable } },
    },
    [destinationPaths.collection]: {
      get: configurationOperation("listDestinations", { result: destinationList, query: destinationQuery }),
      post: configurationOperation("createDestination", { result: destination, body: createDestination, status: 201 }),
    },
    [destinationPaths.detail]: {
      get: configurationOperation("readDestination", { result: destination, path: destinationParams }),
      put: configurationOperation("editDestination", { result: destination, path: destinationParams, body: editDestination }),
    },
    [destinationPaths.archive]: {
      post: configurationOperation("archiveDestination", { path: destinationParams, body: archiveDestination, status: 204 }),
    },
    [destinationPaths.banks]: {
      get: configurationOperation("listRecipientBanks", { result: bankList }),
    },
    [destinationPaths.lookup]: {
      post: configurationOperation("lookupRecipientAccount", { result: lookupView, body: lookupAccount, throttled: true }),
    },
    [destinationPaths.bankReview]: {
      post: configurationOperation("reviewRecipientBankChange", { path: destinationParams, result: bankChangeReview, body: reviewBankChange }),
    },
    [destinationPaths.bankConfirm]: {
      post: configurationOperation("confirmRecipientBankChange", { path: destinationParams, result: destination, body: confirmReview, throttled: true }),
    },
    [splitRulePaths.collection]: {
      get: configurationOperation("listSplitRules", { result: splitRuleList, query: splitRuleQuery }),
      post: configurationOperation("createSplitRuleDraft", { result: rule, body: createSplitRule, status: 201 }),
    },
    [splitRulePaths.forecast]: { get: configurationOperation("readAllocationForecast", { result: splitRuleForecast }) },
    [splitRulePaths.detail]: {
      get: configurationOperation("readSplitRule", { result: rule, path: splitRuleParams }),
      put: configurationOperation("editSplitRule", { result: rule, path: splitRuleParams, body: editSplitRule }),
    },
    [splitRulePaths.pause]: {
      post: configurationOperation("pauseSplitRule", { result: rule, path: splitRuleParams, body: revisionInput }),
    },
    [splitRulePaths.archive]: {
      post: configurationOperation("archiveSplitRule", { path: splitRuleParams, body: revisionInput, status: 204 }),
    },
    [splitRulePaths.review]: {
      post: configurationOperation("reviewSplitRule", { result: splitRuleReview, path: splitRuleParams, body: reviewSplitRule }),
    },
    [splitRulePaths.confirm]: {
      post: configurationOperation("confirmSplitRule", { result: rule, path: splitRuleParams, body: confirmReview, throttled: true }),
    },
    [executionPaths.history]: { get: configurationOperation("listSplitExecutions", { result: executionHistory, query: executionQuery }) },
    [executionPaths.detail]: { get: configurationOperation("readSplitExecution", { result: executionResult, path: executionParams }) },
    [executionPaths.dashboard]: { get: configurationOperation("readSplitDashboard", { result: executionDashboard, query: executionDashboardQuery }) },
    [transactionPaths.collection]: { get: configurationOperation("listTransactions", { result: transactionPage, query: transactionQuery }) },
    [transactionPaths.detail]: { get: configurationOperation("readTransaction", { result: transactionView, path: transactionParams }) },
    [transactionPaths.receipt]: { get: downloadOperation("downloadTransactionReceipt", { path: transactionParams }, ["application/pdf"]) },
    [transactionPaths.statement]: { get: downloadOperation("downloadSalaryAccountStatement", { query: statementQuery }, ["text/csv", "application/pdf"]) },
    [transactionPaths.personalData]: { post: downloadOperation("downloadCustomerData", { body: personalDataInput }, ["application/json"]) },
    [notificationPaths.collection]: { get: configurationOperation("listCustomerNotifications", { query: notificationQuery, result: notificationPage }) },
    [notificationPaths.summary]: { get: configurationOperation("readNotificationSummary", { result: notificationSummary }) },
    [notificationPaths.read]: { post: configurationOperation("markNotificationRead", { path: notificationParams, result: notification }) },
    [notificationPaths.preferences]: {
      get: configurationOperation("readNotificationPreferences", { result: notificationPreferences }),
      put: configurationOperation("updateNotificationPreferences", { body: notificationPreferences, result: notificationPreferences }),
    },
    [customerClosurePath]: {
      get: configurationOperation("readCustomerClosureEligibility", { result: customerClosureView }),
      post: configurationOperation("closeCustomerAccount", { body: customerClosureInput, throttled: true, result: customerClosureView }),
    },
    [executionPaths.receipts]: { get: configurationOperation("listRunNowDeposits", { result: executionReceipts, query: listPage }) },
    [executionPaths.review]: { post: configurationOperation("reviewRunNow", { result: executionReview, body: runNowInput }) },
    [executionPaths.confirm]: { post: configurationOperation("confirmRunNow", { result: executionResult, body: runNowConfirmation, throttled: true }) },
    [salaryPaths.overview]: {
      get: configurationOperation("readSalaryAccount", { result: salary, query: salaryOverviewQuery }),
    },
    [salaryPaths.details]: {
      get: configurationOperation("readSalaryAccountDetails", { result: salaryAccountDetails }),
    },
    [salaryPaths.preferences]: {
      put: configurationOperation("saveSalaryPreferences", { result: salary, body: salaryPreferences }),
    },
    [salaryPaths.retry]: {
      post: configurationOperation("retrySalaryAccount", { result: salary }),
    },
    [salaryPaths.clearPayer]: {
      post: configurationOperation("clearSalaryPayer", { result: salary }),
    },
    [salaryPaths.review]: {
      post: configurationOperation("reviewSalaryDeposit", { result: salary, path: salaryDepositParams, body: salaryDepositReview }),
    },
    [onboardingPaths.overview]: {
      get: { operationId: "readOnboarding", security: sessionSecurity, responses: { 200: overview, ...onboardingResponses } },
    },
    [onboardingPaths.profile]: {
      put: {
        operationId: "saveOnboardingProfile", security: sessionSecurity,
        requestBody: { required: true, content: { "application/json": { schema: profileInput } } },
        responses: {
          200: overview, 400: problem("Malformed request"), 413: problem("Request body exceeds the limit"),
          415: problem("JSON content is required"), 422: problem("Invalid country or phone"), ...onboardingResponses,
        },
      },
    },
    [onboardingPaths.start]: {
      post: { operationId: "startVerification", security: sessionSecurity, responses: {
        200: json(verificationStart, "Owned Didit redirect URL for the BFF"),
        409: problem("Verification cannot be opened in its current state"),
        ...onboardingResponses,
      } },
    },
    [onboardingPaths.refresh]: {
      post: { operationId: "refreshVerification", security: sessionSecurity, responses: { 200: overview, ...onboardingResponses } },
    },
  },
});
