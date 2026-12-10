import { defineConfig, devices } from "@playwright/test";

const port = process.env.MONA_BROWSER_PORT || "3300";
const baseURL = "http://127.0.0.1:" + port;
export default defineConfig({
  testDir: "./tests",
  reporter: "list",
  use: {
    baseURL,
    ...(process.env.MONA_BROWSER_PATH
      ? { launchOptions: { executablePath: process.env.MONA_BROWSER_PATH } }
      : {}),
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer:
    process.env.MONA_BROWSER_EXTERNAL === "true"
      ? undefined
      : {
          command:
            "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p " +
            port,
          url: baseURL,
          reuseExistingServer: false,
          timeout: 30000,
        },
});
