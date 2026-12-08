import "server-only";

export async function sandboxApi(path: string, init?: RequestInit) {
  const { PAY_SPLIT_API_URL: url, BFF_TOKEN: token } = process.env;
  if (!url || !token) return undefined;
  const target = new URL(path, url);
  if (!path.startsWith("/") || target.origin !== new URL(url).origin) {
    throw new Error("Use a configured PaySplit API path.");
  }
  const local = ["127.0.0.1", "localhost"].includes(target.hostname);
  if (target.protocol !== "https:" && !(local && target.protocol === "http:")) {
    throw new Error("Use HTTPS for the hosted sandbox API.");
  }
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return fetch(target, {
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
