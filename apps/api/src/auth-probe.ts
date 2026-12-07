import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { requireToken, safeEqual } from "./security.ts";

const email = z.email();
const password = z.string().min(12).max(64).refine((value) => Buffer.byteLength(value) <= 72);
const code = z.string().regex(/^\d{6}$/);
const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("signup"), email, password }),
  z.object({ action: z.literal("confirm"), email, code }),
  z.object({ action: z.literal("signin"), email, password }),
  z.object({ action: z.literal("request-reset"), email }),
  z.object({ action: z.literal("reset"), email, code, password }),
]);

function sessionDigest(token: string | undefined) {
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    return createHash("sha256").update(token).digest("hex");
  }
}

export function authProbe(db: Pick<PrismaClient, "session">, env: NodeJS.ProcessEnv) {
  const router = Router();
  router.use(requireToken(env.BFF_TOKEN));

  router.get("/session", async (req, res) => {
    const digest = sessionDigest(req.get("x-paysplit-session"));
    const session = digest ? await db.session.findUnique({ where: { digest } }) : null;
    if (!session || session.expiresAt <= new Date()) {
      res.sendStatus(401);
      return;
    }
    res.json({ status: "signed in" });
  });
  router.delete("/session", async (req, res) => {
    const digest = sessionDigest(req.get("x-paysplit-session"));
    if (digest) await db.session.deleteMany({ where: { digest } });
    res.sendStatus(204);
  });

  router.post("/", async (req, res) => {
    const accessCode = req.get("x-paysplit-auth-probe");
    if (!accessCode || !env.AUTH_PROBE_TOKEN || !safeEqual(env.AUTH_PROBE_TOKEN, accessCode)) {
      res.status(401).json({ message: "Invalid test access code." });
      return;
    }
    const parsed = inputSchema.safeParse(req.body);
    if (!parsed.success || !env.SANDBOX_TEST_INBOX ||
        parsed.data.email.toLowerCase() !== env.SANDBOX_TEST_INBOX.toLowerCase()) {
      res.status(400).json({ message: "Check the fields and use the configured test inbox." });
      return;
    }
    const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = env;
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      res.status(503).json({ message: "Supabase Auth is awaiting configuration." });
      return;
    }
    const input = parsed.data;
    const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    if (input.action === "signup") {
      const { error } = await client.auth.signUp({ email: input.email, password: input.password });
      res.status(error ? 400 : 200).json({
        message: error ? "Signup was rejected." : "Check the test inbox for the signup code.",
      });
      return;
    }
    if (input.action === "request-reset") {
      await client.auth.resetPasswordForEmail(input.email);
      res.json({ message: "If the test account is eligible, a reset code will arrive." });
      return;
    }
    if (input.action === "signin") {
      const { data, error } = await client.auth.signInWithPassword({ email: input.email, password: input.password });
      if (error || !data.user?.email_confirmed_at) {
        res.status(401).json({ message: "Sign-in rejected." });
        return;
      }
      const token = randomBytes(32).toString("hex");
      await db.session.create({
        data: {
          digest: createHash("sha256").update(token).digest("hex"),
          expiresAt: new Date(Date.now() + 15 * 60_000),
        },
      });
      res.json({ message: "Signed in.", token });
      return;
    }
    const { data, error } = await client.auth.verifyOtp({
      email: input.email, token: input.code, type: input.action === "reset" ? "recovery" : "email",
    });
    if (error?.status === 0 || (error?.status ?? 0) >= 500) {
      res.status(503).json({ message: "Code verification is temporarily unavailable." });
      return;
    }
    if (error || !data.session) {
      res.status(401).json({ message: "The code is invalid or expired." });
      return;
    }
    if (input.action === "reset") {
      // This isolated probe has exactly one allowed inbox.
      const update = await client.auth.updateUser({ password: input.password });
      if (!update.error) await db.session.deleteMany();
      res.status(update.error ? 400 : 200).json({
        message: update.error ? "Password reset was rejected." : "Password updated. Sign in again.",
      });
      return;
    }
    res.json({ message: "Email verified. You can sign in now." });
  });
  return router;
}
