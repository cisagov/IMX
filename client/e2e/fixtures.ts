import { test as base, expect, type Page } from "@playwright/test";
import environment from "./environment.json" with { type: "json" };

// Mock API responses for browser tests and block requests to external hosts.
export const test = base.extend<{ appPage: Page }>({
  appPage: async ({ page, baseURL }, use) => {
    const origin = new URL(baseURL!).origin;
    let publishedObjectCount = 0;
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      switch (url.pathname) {
        case "/api/config":
          return route.fulfill({ json: environment });
        case "/api/users/me":
          return route.fulfill({ json: environment.user });
        case "/api/taxii/connect":
          return route.fulfill({
            json: {
              title: "Pilot",
              url: "/api/taxii/",
              api_roots: ["https://taxii.example/test-root/"],
              roots: {
                "Test root": {
                  title: "Test root",
                  url: "https://taxii.example/test-root/",
                  collections: {
                    "Test collection": {
                      title: "Test collection",
                      id: "test-collection",
                      can_read: true,
                      can_write: true,
                    },
                  },
                },
              },
              required: [],
            },
          });
        case "/api/taxii/publish":
          publishedObjectCount = route.request().postDataJSON().bundle.objects.length;
          return route.fulfill({
            json: {
              id: "test-status",
              status: "pending",
              total_count: publishedObjectCount,
              pending_count: publishedObjectCount,
              success_count: 0,
              failure_count: 0,
            },
          });
        case "/api/taxii/status":
          return route.fulfill({
            json: {
              id: "test-status",
              status: "complete",
              total_count: publishedObjectCount,
              pending_count: 0,
              success_count: publishedObjectCount,
              failure_count: 0,
            },
          });
        case "/api/alerts/unread":
          return route.fulfill({ json: { hits: { hits: [], total: { value: 0 } } } });
        case "/api/logging":
          return route.fulfill({ json: { message: "Log posted" } });
        case "/api/alerts":
          if (route.request().method() === "PUT") {
            return route.fulfill({ json: { data: { _id: "test-alert", result: "updated" } } });
          }
          return route.fulfill({ json: { hits: [], total: { value: 0 } } });
        case "/api/bundles":
          if (route.request().method() === "POST") {
            return route.fulfill({ json: { _id: "test-bundle", result: "created" } });
          }
          return route.fulfill({ json: { data: { hits: { hits: [], total: { value: 0 } } } } });
        case "/api/submissions/taxii":
          return route.fulfill({ json: { data: { hits: [], total: { value: 0 } } } });
        case "/api/submissions/misp":
          return route.fulfill({ json: { data: [], hasMore: false } });
        case "/api/submissions/taxii/stats":
          return route.fulfill({
            json: { data: { status: { complete: 0, pending: 0, unknown: 0 }, total: 0, day: [] } },
          });
        default:
          return route.fulfill({ status: 404, json: { detail: "Unmocked API route" } });
      }
    });
    await page.goto("/");
    await expect(page).toHaveTitle("IMX");
    await expect(page.getByText("Editor", { exact: true }).first()).toBeVisible();
    await use(page);
  },
});

export { expect };
