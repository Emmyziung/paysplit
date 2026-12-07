import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

export function safeEqual(expected: string, supplied: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(expected), digest(supplied));
}

export function requireToken(token: string | undefined): RequestHandler {
  return (req, res, next) => {
    const authorization = req.get("authorization");
    if (!token || !authorization || !safeEqual(`Bearer ${token}`, authorization)) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    next();
  };
}

export function paystackTestKey(key: string | undefined) {
  return key?.startsWith("sk_test_") ? key : undefined;
}

export function verifyPaystackSignature(
  body: Buffer,
  headers: { modern?: string; legacy?: string },
  options: { apiKey?: string; signingSecret?: string; now: number },
) {
  if (options.signingSecret) {
    const fields = headers.modern?.split(",") ?? [];
    const timestamp = fields.find((part) => part.startsWith("t="))?.slice(2);
    if (!timestamp || !/^\d{10}$/.test(timestamp) || Math.abs(options.now - Number(timestamp)) > 300) {
      return false;
    }
    const expected = createHmac("sha512", options.signingSecret)
      .update(`${timestamp}.`)
      .update(body)
      .digest("hex");
    return fields.some((part) => {
      const signature = /^v1=whk_[A-Za-z0-9]+:([a-f0-9]{128})$/.exec(part)?.[1];
      return signature !== undefined && safeEqual(expected, signature);
    });
  }
  const apiKey = paystackTestKey(options.apiKey);
  if (!apiKey || !headers.legacy) return false;
  const expected = createHmac("sha512", apiKey).update(body).digest("hex");
  return safeEqual(expected, headers.legacy);
}
