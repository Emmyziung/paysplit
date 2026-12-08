import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";

const local = "http://127.0.0.1:4910";
const api = "http://127.0.0.1:4911";
const BFF_TOKEN = randomBytes(32).toString("hex");
const fixture = resolve("../api/test/browser-auth.ts");
const executablePath = process.env.PAY_SPLIT_CHROME_EXECUTABLE;

export default defineConfig({
  testDir: "./test",
  workers: 1,
  timeout: 60_000,
  reporter: "list",
  use: { baseURL: local, browserName: "chromium", launchOptions: executablePath ? { executablePath } : undefined },
  webServer: [
    { command: `node ${JSON.stringify(fixture)}`, url: `${api}/healthz`, env: { BFF_TOKEN } },
    { command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 4910", url: `${local}/sign-in`,
      env: { BFF_TOKEN, PAY_SPLIT_API_URL: api, PAY_SPLIT_WEB_ORIGIN: local } },
  ],
});
