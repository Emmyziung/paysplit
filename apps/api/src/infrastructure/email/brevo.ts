import { z } from "zod";

const endpoint = "https://api.brevo.com/v3/smtp/email";
const accepted = z.union([z.object({ messageId: z.string().min(1) }), z.object({ messageIds: z.array(z.string().min(1)).min(1) })]);
const providerError = z.object({ code: z.string() });
export type EmailDelivery = "accepted" | "retryable" | "rejected" | "uncertain";
export type NoticeEmail = { id: string; recipient: string; title: string; message: string; href: string | null };
export type NoticeMailer = (notice: NoticeEmail) => Promise<EmailDelivery>;

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function brevoMailer(env: NodeJS.ProcessEnv, request = fetch): NoticeMailer | undefined {
  const key = env.BREVO_API_KEY;
  const sender = z.email().safeParse(env.BREVO_SENDER_EMAIL).data;
  const origin = env.PAY_SPLIT_WEB_ORIGIN;
  if (!key || !sender || !origin) return undefined;
  const web = new URL(origin);
  if (web.origin !== origin || web.protocol !== "https:") return undefined;
  return async ({ id, recipient, title, message, href }) => {
    const link = new URL(href ?? "/notifications", web);
    if (link.origin !== web.origin || !z.email().safeParse(recipient).success) return "rejected";
    try {
      const response = await request(endpoint, {
        method: "POST",
        headers: { "api-key": key, Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          sender: { name: "PaySplit", email: sender },
          subject: title,
          textContent: `${message}\n\nOpen PaySplit: ${link.href}`,
          htmlContent: `<p>${escapeHtml(message)}</p><p><a href="${escapeHtml(link.href)}">Open PaySplit</a></p>`,
          headers: { idempotencyKey: id },
          messageVersions: [{ to: [{ email: recipient }] }],
        }),
        signal: AbortSignal.timeout(8_000),
        redirect: "error",
      });
      if (response.status === 429) return "retryable";
      if (response.status >= 500) return "uncertain";
      const result: unknown = await response.json().catch(() => null);
      if (response.ok) return accepted.safeParse(result).success ? "accepted" : "uncertain";
      return providerError.safeParse(result).data?.code === "duplicate_parameter" ? "accepted" : "rejected";
    } catch {
      return "uncertain";
    }
  };
}
