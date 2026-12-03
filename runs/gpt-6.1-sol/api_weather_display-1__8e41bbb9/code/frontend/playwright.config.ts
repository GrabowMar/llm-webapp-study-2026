import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:8000",
    viewport: { width: 1440, height: 1100 },
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run build && python3 -m gunicorn --chdir .. --bind 127.0.0.1:8000 --pythonpath backend app:app",
    url: "http://127.0.0.1:8000/api/health",
    reuseExistingServer: false,
    env: { WEATHER_DATABASE: "data/e2e-weather.sqlite3" },
    timeout: 60000,
  },
});
