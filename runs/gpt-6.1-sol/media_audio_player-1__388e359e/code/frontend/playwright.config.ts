import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

export default defineConfig({
  testDir: "./tests",
  outputDir: "../data/browser-test-results",
  fullyParallel: true,
  workers: 1,
  timeout: 60000,
  expect: { timeout: 10000 },
  use: {
    baseURL: "http://127.0.0.1:8001",
    viewport: { width: 1440, height: 1000 },
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      args: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [],
    },
  },
  webServer: {
    command: "python3 -m gunicorn --bind 127.0.0.1:8001 --pythonpath backend app:app",
    cwd: root,
    url: "http://127.0.0.1:8001/api/health",
    env: { DATABASE_PATH: `${root}/data/browser-tests-${process.pid}.sqlite3` },
    reuseExistingServer: false,
  },
});
