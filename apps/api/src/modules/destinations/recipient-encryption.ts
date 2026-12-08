import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import { accountNumber } from "@paysplit/contracts/destinations";

const recipient = z.strictObject({ accountNumber, accountName: z.string().min(1).max(160) });
type Recipient = z.infer<typeof recipient>;

export function recipientEncryption(secret: string | undefined) {
  if (!secret) return undefined;
  if (!/^[A-Za-z0-9_-]{43}$/.test(secret)) throw Error("Use a 32-byte base64url recipient encryption key");
  const key = Buffer.from(secret, "base64url");
  if (key.length !== 32 || key.toString("base64url") !== secret) throw Error("Use a 32-byte base64url recipient encryption key");

  return {
    encrypt(customerId: string, bankCode: string, value: Recipient) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(`paysplit-recipient:v1:${customerId}:${bankCode}`));
      const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
      return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
    },
    decrypt(customerId: string, bankCode: string, value: string) {
      const [format, iv, tag, encrypted, remaining] = value.split(".");
      if (format !== "v1" || !iv || !tag || !encrypted || remaining !== undefined) throw Error("Invalid recipient envelope");
      const cipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), { authTagLength: 16 });
      cipher.setAAD(Buffer.from(`paysplit-recipient:v1:${customerId}:${bankCode}`));
      cipher.setAuthTag(Buffer.from(tag, "base64url"));
      const decoded = Buffer.concat([cipher.update(Buffer.from(encrypted, "base64url")), cipher.final()]);
      return recipient.parse(JSON.parse(decoded.toString("utf8")));
    },
  };
}
