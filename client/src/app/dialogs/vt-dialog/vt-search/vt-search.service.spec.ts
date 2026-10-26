import "@angular/compiler";
import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from "@angular/common/http";
import { of, throwError } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import { VtSearchService } from "./vt-search.service";
import { EnvService } from "../../../env-service/env.service";

function setup(get: ReturnType<typeof vi.fn>) {
  return new VtSearchService(
    { get } as unknown as HttpClient,
    {
      imxServerUrl: "http://localhost:3001",
      getImxServerHttpOptions: EnvService.prototype.getImxServerHttpOptions,
    } as unknown as EnvService,
  );
}

describe("VirusTotal request contracts", () => {
  it("sends the indicator as a query param with JSON content type", async () => {
    const get = vi.fn((_url: string, _options: { headers: HttpHeaders; params: HttpParams }) =>
      of({ data: { id: "sample" } }),
    );
    await setup(get).vtHashSearch("hash");
    const [url, options] = get.mock.calls[0];
    expect(url).toBe("http://localhost:3001/vt/hash");
    expect(options.params.get("hash")).toBe("hash");
    expect(options.headers.get("Content-Type")).toBe("application/json");
  });
  it("omits a null cursor from relationship query params", async () => {
    const get = vi.fn((_url: string, _options: { params: HttpParams }) => of({ data: [] }));
    await setup(get).vtIpResolutions("8.8.8.8", 10, null);
    const [url, options] = get.mock.calls[0];
    expect(url).toBe("http://localhost:3001/vt/ip-resolutions");
    expect(options.params.get("ip")).toBe("8.8.8.8");
    expect(options.params.get("limit")).toBe("10");
    expect(options.params.has("cursor")).toBe(false);
  });
  it("returns a structured empty result when VirusTotal has no match", async () => {
    const get = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 })));
    await expect(setup(get).vtHashSearch("hash")).resolves.toMatchObject({
      status: 404,
      data: null,
    });
  });
  it("rejects upstream failures so callers can end their loading state", async () => {
    const error = new HttpErrorResponse({ status: 503 });
    const get = vi.fn(() => throwError(() => error));
    await expect(setup(get).vtHashSearch("hash")).rejects.toBe(error);
  });
});
