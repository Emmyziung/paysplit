import { salaryAccountApi } from "../../../../lib/server/salary-account-api";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET() {
  const result = await salaryAccountApi.details();
  if (result.status === "ok") return Response.json(result.value, { headers });
  if (result.status === "signed-out") return new Response(null, { status: 401, headers });
  if (result.status === "not-found" || (result.status === "failed" && result.problem?.status === 403)) {
    return new Response(null, { status: 404, headers });
  }
  return new Response(null, { status: 503, headers });
}
