import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, expect, it, vi } from "vitest";
import { validateDatabaseTarget } from "../../database-config.ts";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { recipientEncryption } from "../destinations/recipient-encryption.ts";
import { salaryProvisioning } from "./salary-account.service.ts";
import { salaryEncryptionScope } from "./salary.repository.ts";

const url = process.env.DATABASE_URL;
if (!url || process.env.PAY_SPLIT_DATABASE_TARGET !== "test") throw new Error("Use the isolated paysplit_test environment");
validateDatabaseTarget(url, "test");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 4 }) });
const workflows = { NG: randomUUID() };
const encryption = recipientEncryption(randomBytes(32).toString("base64url"));
if (!encryption) throw new Error("Salary fixture encryption is unavailable");

async function profile(country: string, status: string) {
  return db.customer.create({ data: {
    supabaseUserId: randomUUID(), email: `provision-${randomUUID()}@example.test`,
    firstName: "Salary", lastName: "Fixture", country, phone: "+2348030000042",
    verificationAttempts: { create: { country, workflowId: workflows.NG, status, reviewedAt: new Date(), method: "nin" } },
  } });
}

afterAll(() => db.$disconnect());

it("recovers a provisioning timeout once and leaves other markets and incomplete KYC restricted", async () => {
  const eligible = await profile("NG", "approved");
  const pending = await profile("NG", "pending_review");
  const international = await profile("US", "approved");
  const fixture = {
    providerCustomerCode: `CUS_${randomUUID()}`, providerAccountId: randomUUID(),
    accountName: "Fixture Account", accountNumber: "1000000042", bankName: "Test Bank",
  };
  const provision = vi.fn().mockRejectedValueOnce(new Error("Timeout after acceptance")).mockResolvedValue(fixture);
  const run = salaryProvisioning(db, { workflows, nigeriaPayments: true }, {
    provision,
    verify: vi.fn(),
    listDeposits: vi.fn(),
  }, encryption);
  await Promise.all([run(), run()]);
  expect(provision).toHaveBeenCalledTimes(1);
  const initial = await db.salaryAccount.findUniqueOrThrow({ where: { customerId: eligible.id } });
  expect(initial).toMatchObject({ status: "pending", accountDetails: null, attempts: 1 });
  expect(await db.salaryAccount.count({ where: { customerId: { in: [pending.id, international.id] } } })).toBe(0);

  await db.salaryAccount.update({ where: { customerId: eligible.id }, data: { dueAt: new Date(0) } });
  await Promise.all([run(), run()]);
  expect(provision).toHaveBeenCalledTimes(2);
  const active = await db.salaryAccount.findUniqueOrThrow({ where: { customerId: eligible.id } });
  expect(active).toMatchObject({ status: "active", accountLast4: "0042", bankName: "Test Bank", providerAccountId: fixture.providerAccountId });
  expect(active.accountDetails).not.toContain(fixture.accountNumber);
  expect(encryption.decrypt(eligible.id, salaryEncryptionScope, active.accountDetails ?? "")).toEqual({
    accountName: fixture.accountName, accountNumber: fixture.accountNumber,
  });
});
