import { defineConfig } from "@playwright/test";

const api = "http://127.0.0.1:18432";
const web = "http://127.0.0.1:13130";

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  workers: 1,
  use: { baseURL: web, timezoneId: "Asia/Bangkok" },
  webServer: [
    { command: "node tests/e2e/api.ts", url: api },
    {
      command: "pnpm start --port 13130",
      env: { API_BASE_URL: api, OWNER_ORIGIN: "http://localhost:13130", NEXT_TELEMETRY_DISABLED: "1" },
      url: web,
    },
  ],
});
