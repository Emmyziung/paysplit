const [method, route, body] = process.argv.slice(2);
if (!["GET", "POST"].includes(method) || !/^\/internal\/(operator(?:\/|$)|cron$)/.test(route ?? "")) {
  console.error("Usage: pnpm probe GET|POST /internal/operator/... [JSON]");
  process.exit(1);
}
const url = new URL(process.env.PAY_SPLIT_API_URL || "http://127.0.0.1:4000");
if (url.protocol !== "https:" && !(url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname))) {
  console.error("Use HTTPS for a hosted sandbox API URL.");
  process.exit(1);
}
const token = route === "/internal/cron" ? process.env.CRON_TOKEN : process.env.OPERATOR_TOKEN;
if (!token) {
  console.error("Set the token for this command in .env.");
  process.exit(1);
}
const response = await fetch(new URL(route, url), {
  method,
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body,
  redirect: "error",
  signal: AbortSignal.timeout(90_000),
});
console.log(response.status, await response.text());
if (!response.ok) process.exitCode = 1;
