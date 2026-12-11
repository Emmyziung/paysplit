import { statementQuery, transactionPaths } from "@paysplit/contracts/transactions";
import { customerDownload, downloadProblem } from "../../../../lib/server/customer-download";

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams;
  const query = Object.fromEntries(searchParams);
  const parsed = statementQuery.safeParse(query);
  if (!parsed.success || searchParams.size !== Object.keys(query).length) {
    return downloadProblem(422, parsed.error?.issues[0]?.message ?? "Check the statement dates and format.");
  }
  return customerDownload(`${transactionPaths.statement}?${searchParams}`, parsed.data.format === "csv" ? "text/csv" : "application/pdf");
}
