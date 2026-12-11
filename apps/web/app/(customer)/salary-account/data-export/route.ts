import { personalDataInput, transactionPaths } from "@paysplit/contracts/transactions";
import { customerDownload, downloadProblem } from "../../../../lib/server/customer-download";
import { isSameOrigin } from "../../../../lib/server/web-origin";

const maxBytes = 8_192;

export async function POST(request: Request) {
  if (!await isSameOrigin()) return downloadProblem(403, "Open this download from PaySplit.");
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
    return downloadProblem(415, "Send the PaySplit form as JSON.");
  }
  const reader = request.body?.getReader();
  if (!reader) return downloadProblem(400, "Enter your current password.");
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return downloadProblem(413, "The request is too large.");
      }
      text += decoder.decode(value, { stream: true });
    }
    const parsed = personalDataInput.safeParse(JSON.parse(text + decoder.decode()));
    if (!parsed.success) return downloadProblem(422, "Enter your current password.");
    return customerDownload(transactionPaths.personalData, "application/json", parsed.data);
  } catch {
    return downloadProblem(400, "Check the PaySplit download form.");
  }
}
