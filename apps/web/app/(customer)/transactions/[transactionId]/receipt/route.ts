import { transactionParams, transactionPaths } from "@paysplit/contracts/transactions";
import { customerDownload, downloadProblem } from "../../../../../lib/server/customer-download";

export async function GET(_request: Request, context: { params: Promise<{ transactionId: string }> }) {
  const params = transactionParams.safeParse(await context.params);
  if (!params.success) return downloadProblem(404, "This receipt is unavailable.");
  const path = transactionPaths.receipt.replace("{transactionId}", encodeURIComponent(params.data.transactionId));
  return customerDownload(path, "application/pdf");
}
