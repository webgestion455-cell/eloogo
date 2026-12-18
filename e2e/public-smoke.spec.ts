import { expect, test } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "https://eloogo.app";
const publicRoutes = ["/", "/marketplace"];

for (const route of publicRoutes) {
  test(`public page ${route} responds and renders document content`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    const response = await page.goto(route, { waitUntil: "domcontentloaded" });

    expect(response, `No document response for ${route}`).not.toBeNull();
    expect(response!.status(), `Unexpected HTTP status for ${route}`).toBeLessThan(500);
    await expect(page.locator("body")).toBeVisible();
    await expect(page.locator("body")).not.toBeEmpty();
    await page.waitForLoadState("networkidle").catch(() => undefined);

    expect(pageErrors, `Uncaught browser errors on ${route}`).toEqual([]);
  });
}

test("homepage does not return failed same-origin stylesheets", async ({ page }) => {
  const failedStylesheets: string[] = [];
  const origin = new URL(baseURL).origin;

  page.on("response", (response) => {
    const request = response.request();
    if (
      request.resourceType() === "stylesheet" &&
      new URL(response.url()).origin === origin &&
      response.status() >= 400
    ) {
      failedStylesheets.push(`${response.status()} ${response.url()}`);
    }
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle").catch(() => undefined);

  expect(failedStylesheets).toEqual([]);
});
