import { isIP } from "node:net";
import { authHeaders, sessionCredential } from "@paysplit/contracts";
import type { Request, RequestHandler, Response } from "express";
import type { z } from "zod";
import { AuthError } from "./auth.errors.ts";

const formFields = new Set(["firstName", "lastName", "email", "password", "currentPassword", "confirmPassword", "country", "phone"]);

export function authCommand<Input>(schema: z.ZodType<Input>, command: (input: Input, req: Request, res: Response) => Promise<void>): RequestHandler {
  return async (req, res) => {
    const input: unknown = req.body;
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      const fields: Record<string, string[]> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (typeof field === "string" && formFields.has(field)) {
          fields[field] ??= [];
          fields[field].push(issue.code === "invalid_type" ? "Enter a value for this field." : issue.message);
        }
      }
      throw new AuthError("VALIDATION_FAILED", { fields });
    }
    await command(parsed.data, req, res);
  };
}

export function clientIp(req: Request) {
  const ip = req.get(authHeaders.clientIp);
  if (!ip || !isIP(ip)) throw new AuthError("INVALID_REQUEST");
  return ip;
}

export function readCredential(req: Request) {
  const parsed = sessionCredential.safeParse(req.get(authHeaders.session));
  return parsed.success ? parsed.data : undefined;
}

export function requireCredential(req: Request) {
  const credential = readCredential(req);
  if (!credential) throw new AuthError("UNAUTHENTICATED");
  return credential;
}
