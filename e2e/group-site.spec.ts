import { expect, test, type Page } from "@playwright/test";

/**
 * A group's pages below /g/<slug> on the website of all groups (src/web/base.ts). The API is answered
 * here: only the test site has such groups. Asking anywhere but below the group's address fails.
 */
const G = "/g/sv-weekend";

async function serve(page: Page, signedIn: boolean) {
  const outside: string[] = [];
  await page.route(/\/api\//, (r) => {
    const { pathname } = new URL(r.request().url());
    if (!pathname.startsWith(`${G}/api/`)) {
      outside.push(pathname);
      return r.fulfill({ status: 500, json: {} });
    }
    const answers: Record<string, unknown> = {
      "/api/public/site": { title: "Sunnyvale 周末羽毛球", theme: "minimal-forest" },
      "/api/auth/session": { enabled: true, signedIn, email: signedIn ? "ming@example.com" : null, hasMember: false },
      "/api/public/home": { currentEvents: [], pastEvents: [], leaderboard: null },
    };
    const json = answers[pathname.slice(G.length)];
    return json ? r.fulfill({ json }) : r.fulfill({ status: 404, json: { error: { code: "x", message: "x" } } });
  });
  return outside;
}

test("a group's pages stay below its address, and ask only there", async ({ page }) => {
  const outside = await serve(page, false);
  await page.goto(`${G}/`);
  await expect(page.getByRole("banner").getByRole("link", { name: "Sunnyvale 周末羽毛球" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "forest");
  expect(await page.locator('link[rel="manifest"]').getAttribute("href")).toContain(`${G}/manifest.webmanifest`);

  // Every link on the page is the group's own, and tapping one does not load the site again.
  const links = await page
    .locator('a[href^="/"]')
    .evaluateAll((all) => all.map((a) => a.getAttribute("href") as string));
  expect(links.length).toBeGreaterThan(1);
  for (const href of links) expect(href).toMatch(/^\/g\/sv-weekend\//);
  await page.evaluate(() => Object.assign(window, { same: true }));
  await page.locator(`a[href="${G}/privacy"]`).first().click();
  await expect(page).toHaveURL(`${G}/privacy`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => (window as { same?: boolean }).same)).toBe(true);
  await page.goBack();
  await expect(page).toHaveURL(`${G}/`);
  expect(outside).toEqual([]);
});

test("signing in goes through the group's own address", async ({ page }) => {
  await serve(page, false);
  let asked = "";
  await page.route(`**${G}/api/auth/google*`, (r) => {
    asked = new URL(r.request().url()).pathname;
    return r.fulfill({ contentType: "text/html", body: "google" });
  });
  await page.goto(`${G}/login`);
  await page.getByRole("button", { name: /Google/ }).click();
  await expect.poll(() => asked).toBe(`${G}/api/auth/google`);
});

test("what a browser remembers of a group is not the next group's", async ({ page }) => {
  await serve(page, false);
  await page.goto(`${G}/`);
  await expect(page.locator("html")).toHaveAttribute("data-accent", "forest");
  const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("site-")));
  expect(kept.length).toBeGreaterThan(0);
  for (const key of kept) expect(key).toMatch(/^\/g\/sv-weekend:/);
});
