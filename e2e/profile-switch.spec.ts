import { test, expect } from "@playwright/test";

for (const role of ["owner", "organizer"] as const) {
  test(`${role} goes to their own 活动 and back to 管理 by the tabs`, async ({ page }) => {
    await page.route("**/api/auth/session", (route) =>
      route.fulfill({ json: { signedIn: true, email: "manager@gmail.com", hasMember: true, pending: false, role } }),
    );
    await page.route("**/api/admin/google/members", (route) =>
      route.fulfill({
        json: {
          active: [],
          inactive: [],
          deleted: [],
          pending: [],
          organizers: null,
          viewer: {
            id: "M007",
            role,
            caps:
              role === "owner"
                ? ["owner", "data", "group", "events.create", "event", "payee", "members.read", "self"]
                : ["events.create", "event", "payee", "members.read", "self"],
          },
        },
      }),
    );
    await page.route("**/api/admin/google/events**", (route) =>
      route.fulfill({ json: { current: [], past: [], morePast: false } }),
    );
    await page.route("**/api/m/session/me", (route) =>
      route.fulfill({
        json: { id: "M007", username: "Manager", active: true, canAdmin: true, isOwner: role === "owner" },
      }),
    );
    await page.route("**/api/m/session/events", (route) =>
      route.fulfill({ json: { events: [], history: [], friendCap: 3 } }),
    );
    await page.goto("/admin/google");
    const tabs = page.getByRole("navigation", { name: "主导航" });
    await expect(tabs.getByRole("link", { name: "管理" })).toHaveAttribute("aria-current", "page");
    await tabs.getByRole("link", { name: "活动" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "活动" })).toBeVisible();
    await expect(page.getByRole("link", { name: "新建活动" })).toBeVisible();
    await tabs.getByRole("link", { name: "管理" }).click();
    await expect(page).toHaveURL(/\/admin\/google$/);
  });
}
