import "server-only";

export async function sandboxApi(path: string, init?: RequestInit) {
  const { PAY_SPLIT_API_URL: url, BFF_TOKEN: token } = process.env;
  if (!url || !token) return undefined;
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return fetch(new URL(path, url), {
    ...init,
    headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(75_000),
  });
}

export async function hostingStatus() {
  try {
    const response = await sandboxApi("/internal/hosting");
    if (!response) return "Awaiting configuration";
    if (!response.ok) return "API or database unavailable";
    const result: { database?: unknown } = await response.json();
    return result.database === "verified" ? "Database round trip verified" : "Database reachable";
  } catch {
    return "API or database unavailable";
  }
}
