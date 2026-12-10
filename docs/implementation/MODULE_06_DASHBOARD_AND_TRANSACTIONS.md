# Module 6 follow-up — Dashboard, Split Rules, and Transactions

## 1. Scope

Bring the transaction-viewing portion of FR-22 and FR-23 forward from Module 9. The dashboard shows posted allocations and the expected salary partition. Split Rules shows the same forecast. The transaction feed covers verified deposits and Wallet allocations. Module 7 will supply Beneficiary transfer records. [Delivery plan](../delivery/FULL_STACK_EXECUTION_PLAN.md)

## 2. Implementation

- The transaction query groups each deposit and each outgoing Wallet posting into one customer-facing movement. The owner-scoped list and detail endpoints use the same query as the monthly chart. Deposits show Paystack payment time. Wallet allocations show ledger posting time. The chart groups posted movements in Lagos months and opens at the first allocation. [Transaction service](../../apps/api/src/modules/transactions/transactions.service.ts)
- The forecast applies rule priority and full-amount-or-skip to the saved expected salary. Both the Dashboard and Split Rules page use the same forecast. Configured Beneficiary rules appear in the forecast while the historical chart awaits completed Beneficiary settlement records from Module 7. [Forecast service](../../apps/api/src/modules/split-rules/split-rules.service.ts)
- The list and detail routes reuse the authenticated customer API and server-only DAL. The existing transaction records are read in place.

## 3. Design references

Inspected the three requested nodes from the saved PaySplit export on December 10, 2026. The chart uses the owner's side-by-side layout with both categories starting at zero. Allocation Progress uses striped, named rule segments. Recent Activity and Transactions use the same row presentation with type filters. The mobile Transactions icon is the exported 24 px Figma icon from node `6260:6095`. [Dashboard](https://www.figma.com/design/lvhOGOmnrBQYJDRNdbIP9D/PaySplit?node-id=6003-23331) · [Split Rules](https://www.figma.com/design/lvhOGOmnrBQYJDRNdbIP9D/PaySplit?node-id=6057-29713) · [Transactions](https://www.figma.com/design/lvhOGOmnrBQYJDRNdbIP9D/PaySplit?node-id=6170-44387)

## 4. Verification

- The focused PostgreSQL tests passed with the restricted runtime role. They cover the Lagos midnight boundary, two movements with the same posting time, access to another customer's transaction, Wallet journal deduplication, period paging, and an unaffordable rule followed by two rules that fit.
- The browser salary journey passed with both chart series, a zero Beneficiary total, the forecast and action menu, and navigation from Recent Activity through the full ledger to a transaction detail. The test checks the distinction between the posted chart amount and the expected future allocation.
- A local PostgreSQL cluster running in Lagos exposed that the Prisma adapter expects UTC timestamp responses. Local API connection options now pin the session to UTC. Lagos determines displayed dates and month cutoffs. [Database connection configuration](../../apps/api/src/database-config.ts)
- The release passed all 82 local API tests, eight Chromium journeys, and GitHub CI. The designated sandbox account showed ₦10,500 on the Wallet chart and two posted outgoing allocations totaling ₦10,500 in the full ledger. Both allocation panels used the saved ₦10,000 salary baseline. [Release checks](https://github.com/Emmyziung/paysplit/actions/runs/48569618373)
- Hosted testing exposed a race between the initial chart tap and React hydration. The chart now uses native popovers so touch and keyboard selection work as soon as the server-rendered bars are visible. Chromium verified the first tap with JavaScript disabled.
