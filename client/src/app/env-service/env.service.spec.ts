import "@angular/compiler";
import { HttpClient } from "@angular/common/http";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { of, throwError } from "rxjs";
import { EnvService } from "./env.service";

beforeEach(() => localStorage.clear());

function service(
  user = { username: "reader", roles: ["reader", "writer"] },
  changelog = "## 1.0.0 (2026-01-01)\n### Added\n* Example",
) {
  const config = {
    user,
    user_list: [],
    aisTaxiiProxy: { url: "https://taxii.example.test/", roots: [{ apiPath: "ingest" }] },
  };
  const get = vi.fn((url: string) =>
    url.endsWith("/config") ? of(config) : url.endsWith("/users/me") ? of(user) : of(changelog),
  );
  return { env: new EnvService({ get } as unknown as HttpClient), get, config };
}

describe("server session and configuration contracts", () => {
  it("loads the API configuration, user and deployment catalog before becoming ready", async () => {
    const { env, config } = service();
    await expect(env.loadEnv()).resolves.toBe(true);
    expect(env.isInit()).toBe(true);
    expect(env.getUsername()).toBe("reader");
    expect(env.getConfig("aisTaxiiProxy")).toEqual(config.aisTaxiiProxy);
    expect(env.getChangelog()[0]?.version).toBe("1.0.0");
  });

  it("loads historical changelog entries with linked version headings", async () => {
    const { env } = service(
      undefined,
      "## [1.0.0](../../compare/v0.9.0...v1.0.0) (2026-01-01)\n### Added\n* Example",
    );
    await env.loadEnv();
    expect(env.getChangelog()).toEqual([
      { version: "1.0.0", date: "2026-01-01", sections: [{ title: "Added", items: ["Example"] }] },
    ]);
  });

  it("ignores role order but logs out when roles are added or removed", async () => {
    const { env, get } = service();
    await env.loadEnv();
    const logout = vi.spyOn(env, "logout").mockImplementation(() => {});
    get.mockImplementation(() => of({ username: "reader", roles: ["writer", "reader"] }));
    await env.checkAuth("/bundle");
    expect(logout).not.toHaveBeenCalled();
    get.mockImplementation(() => of({ username: "reader", roles: ["reader"] }));
    await env.checkAuth("/bundle");
    expect(logout).toHaveBeenCalledOnce();
    get.mockImplementation(() => of({ username: "reader", roles: ["reader", "admin"] }));
    await env.checkAuth("/bundle");
    expect(logout).toHaveBeenCalledTimes(2);
  });

  it("rejects failed configuration initialization and leaves readiness false", async () => {
    const error = new Error("configuration unavailable");
    const env = new EnvService({ get: () => throwError(() => error) } as unknown as HttpClient);
    await expect(env.loadEnv()).rejects.toBe(error);
    expect(env.isInit()).toBe(false);
    expect(env.getError()).toBe(error.message);
  });
});
