import "@angular/compiler";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { firstValueFrom, of, throwError } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import type { EnvService } from "../env-service/env.service";
import { Analyst1Service } from "./analyst1.service";

function setup(http: { get?: unknown; post?: unknown }) {
  const checkAuth = vi.fn(async () => true);
  const getImxServerHttpOptions = vi.fn((params?: unknown) => ({ headers: {}, params }));
  const env = {
    imxServerUrl: "https://imx.example/api",
    checkAuth,
    getImxServerHttpOptions,
  } as unknown as EnvService;
  return { service: new Analyst1Service(env, http as unknown as HttpClient), checkAuth };
}

describe("Analyst1Service", () => {
  it("searches evidence with a page size, adding the page only when one is requested", async () => {
    const response = { results: [], page: 1, totalPages: 1, totalResults: 0 };
    const get = vi.fn(() => of(response));
    const { service } = setup({ get });

    await expect(firstValueFrom(service.searchEvidence("apt 1"))).resolves.toBe(response);
    await firstValueFrom(service.searchEvidence("apt 1", 3));

    expect(get).toHaveBeenNthCalledWith(1, "https://imx.example/api/a1/evidence", {
      headers: {},
      params: { search_term: "apt 1", page_size: 10 },
    });
    expect(get).toHaveBeenNthCalledWith(2, "https://imx.example/api/a1/evidence", {
      headers: {},
      params: { search_term: "apt 1", page_size: 10, page: 3 },
    });
  });

  it("encodes IDs in the request path", async () => {
    const get = vi.fn(() => of({}));
    const { service } = setup({ get });

    await firstValueFrom(service.getEvidence("a/b"));
    await service.getEvidenceStix("a/b");
    await service.getThreatActor("a/b");
    await service.getIndicatorIds("a/b");

    expect(get.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      "https://imx.example/api/a1/evidence/a%2Fb",
      "https://imx.example/api/a1/evidence/a%2Fb/stix",
      "https://imx.example/api/a1/actor/a%2Fb",
      "https://imx.example/api/a1/evidence/a%2Fb/indicators",
    ]);
  });

  it("treats indicator ID failures and non-array responses as no indicators", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failing = setup({ get: () => throwError(() => new Error("unavailable")) });
    const malformed = setup({ get: () => of({ message: "unexpected" }) });

    await expect(failing.service.getIndicatorIds("evidence-1")).resolves.toEqual([]);
    await expect(malformed.service.getIndicatorIds("evidence-1")).resolves.toEqual([]);
    consoleError.mockRestore();
  });

  it("requests STIX 1 XML from the IMX server after checking the session", async () => {
    const post = vi.fn(() => of("<stix/>"));
    const { service, checkAuth } = setup({ post });
    const evidencePackage = {
      evPkgs: [{ evID: "evidence-1", indIDs: ["indicator-1"] }],
      forExport: true,
    };

    await expect(service.getStixOne(evidencePackage)).resolves.toBe("<stix/>");

    expect(checkAuth).toHaveBeenCalledWith("/bundle");
    expect(post).toHaveBeenCalledWith(
      "https://imx.example/api/a1/stix-one",
      evidencePackage,
      expect.objectContaining({ responseType: "text" }),
    );
  });

  it("rejects a STIX 1 export with the reason given by the server", async () => {
    const reason = "TLP CLEAR is not accepted.";
    const { service } = setup({
      post: () =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              statusText: "Bad Request",
              error: JSON.stringify({ status_code: 400, message: reason }),
            }),
        ),
    });

    await expect(service.getStixOne({ evPkgs: [], forExport: true })).rejects.toThrow(reason);
  });
});
