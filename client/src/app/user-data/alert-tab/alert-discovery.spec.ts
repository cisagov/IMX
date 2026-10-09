import "@angular/compiler";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { of, throwError } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import { discoverAlertRoots } from "./alert-discovery";
import type { EnvService } from "../../env-service/env.service";
import type { StixService } from "../../stix-service.service";

const env = {
  getConfigObj: (_field: string, key: string) =>
    ({ url: "https://taxii.example/", apiVersion: "2.1" })[key as "url" | "apiVersion"],
} as unknown as EnvService;
const headers = new HttpHeaders({ "X-Certificate": "selected-certificate" });
const stix = { getCertHeader: async () => headers } as unknown as StixService;

describe("alert TAXII discovery", () => {
  it("uses certificate headers for discovery, root details, and collections", async () => {
    const get = vi.fn((url: string, _options: { headers: HttpHeaders }) => {
      if (url.endsWith("taxii2/")) return of({ api_roots: ["https://taxii.example/root/"] });
      if (url.endsWith("collections/"))
        return of({
          collections: [
            { id: "read-only", can_write: false },
            { id: "writable", can_write: true },
          ],
        });
      return of({ title: "Example root" });
    });
    const roots = await discoverAlertRoots({ get } as unknown as HttpClient, stix, env);
    expect(roots).toEqual([
      {
        title: "Example root",
        apiPath: "root",
        childRoot: "root",
        collections: [{ id: "writable", can_write: true }],
      },
    ]);
    expect(get.mock.calls).toHaveLength(3);
    expect(get.mock.calls.every((call) => call[1].headers === headers)).toBe(true);
  });

  it("rejects failed root requests so callers can clear their loading state", async () => {
    const error = new Error("root unavailable");
    const get = vi.fn((url: string) =>
      url.endsWith("taxii2/")
        ? of({ api_roots: ["https://taxii.example/root/"] })
        : throwError(() => error),
    );
    await expect(discoverAlertRoots({ get } as unknown as HttpClient, stix, env)).rejects.toBe(
      error,
    );
  });
});
