import { expect, test } from "@playwright/test";

test("search, units, missing cities, and the five most recent lookups", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  const weather = page.getByRole("region", { name: "Current weather" });
  await expect(weather.getByRole("heading")).toContainText("London");
  await page.screenshot({ path: "test-results/overview-desktop.png", fullPage: true });
  await page.getByRole("textbox", { name: "Search for a city" }).fill("London");
  await page.getByRole("button", { name: /^Search/ }).click();
  await expect(page.getByRole("complementary").getByRole("button").first()).toContainText("London");
  await page.getByRole("button", { name: "Fahrenheit", exact: true }).click();
  await expect(weather.getByText("61", { exact: true })).toBeVisible();
  for (const city of ["Paris", "Tokyo", "Sydney", "New York", "Atlantis"]) {
    await page.getByRole("textbox", { name: "Search for a city" }).fill(city);
    await page.getByRole("button", { name: /^Search/ }).click();
    await expect(page.getByRole("complementary").getByRole("button").first()).toContainText(city);
  }
  await expect(weather).toContainText("No weather data for Atlantis");
  await expect(page.getByRole("complementary").getByRole("button")).toHaveCount(5);
  await page.getByRole("complementary").getByRole("button").filter({ hasText: "Paris" }).click();
  await expect(weather.getByRole("heading")).toContainText("Paris");
  await page.reload();
  await expect(page.getByRole("button", { name: "Fahrenheit", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

test("account registration and authenticated report lifecycle", async ({ page }) => {
  const suffix = Date.now().toString();
  const username = `keeper-${suffix}`;
  const city = `Lisbon-${suffix}`;
  await page.goto("/");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create account", exact: true }).last().click();
  await expect(dialog).toContainText("Username must be between 3 and 50 characters.");
  await dialog.getByLabel("Username", { exact: true }).fill(username);
  await dialog.getByLabel("Password", { exact: true }).fill("safe-password-123");
  await dialog.getByRole("button", { name: "Create account", exact: true }).last().click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText(username, { exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Weather reports" }).click();
  await page.getByRole("button", { name: "Add report", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("City", { exact: true }).fill(city);
  await dialog.getByLabel("Country").fill("Portugal");
  await dialog.getByLabel("Temperature (°C)").fill("18.5");
  await dialog.getByLabel("Condition").fill("Sunny");
  await dialog.getByLabel("Humidity (%)").fill("120");
  await dialog.getByRole("button", { name: "Add report", exact: true }).click();
  await expect(dialog).toContainText("Humidity must be between 0 and 100.");
  await dialog.getByLabel("Humidity (%)").fill("55");
  await dialog.getByLabel("Wind (km/h)").fill("8");
  await dialog.getByRole("button", { name: "Add report", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const row = page.getByRole("row").filter({ hasText: city });
  await expect(row).toBeVisible();
  await page.getByRole("button", { name: `Edit ${city}`, exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Temperature (°C)").fill("20");
  await dialog.getByLabel("Humidity (%)").fill("");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(row).toContainText("20°C");
  await expect(row.getByRole("cell").nth(3)).toHaveText("—");
  await page.getByRole("button", { name: `Delete ${city}`, exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Keep report" }).click();
  await expect(row).toBeVisible();
  await page.getByRole("button", { name: `Delete ${city}`, exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete report", exact: true }).click();
  await expect(row).not.toBeVisible();
  await page.reload();
  await expect(page.getByText(username, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText(username, { exact: true })).not.toBeVisible();
  await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Username", { exact: true }).fill(username);
  await dialog.getByLabel("Password", { exact: true }).fill("safe-password-123");
  await dialog.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText(username, { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByText(username, { exact: true })).not.toBeVisible();
});

test("mobile layout is usable without page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Current weather" }).getByRole("heading")).toContainText("London");
  await expect(page.getByRole("textbox", { name: "Search for a city" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/overview-mobile.png", fullPage: true });
  await page.getByRole("button", { name: "Weather reports", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "City reports" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const width of [320, 768, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
