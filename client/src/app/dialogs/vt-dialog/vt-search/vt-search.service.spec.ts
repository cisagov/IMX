import "@angular/compiler";
import { HttpClient, HttpErrorResponse, HttpHeaders } from "@angular/common/http";
import { of, throwError } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import { VtSearchService } from "./vt-search.service";
import { EnvService } from "../../../env-service/env.service";

function setup(post: ReturnType<typeof vi.fn>) {
  return new VtSearchService(
    { post } as unknown as HttpClient,
    {
      imxServerUrl: "http://localhost:3001",
    } as unknown as EnvService,
  );
}

describe("VirusTotal request contracts", () => {
  it("sends JSON content type through immutable HttpHeaders", async () => {
    const post = vi.fn((_url: string, _body: unknown, _options: { headers: HttpHeaders }) =>
      of({ data: { id: "sample" } }),
    );
    await setup(post).postVtHashSearch("hash");
    expect(post.mock.calls[0][2].headers.get("Content-Type")).toBe("application/json");
  });
  it("returns a structured empty result when VirusTotal has no match", async () => {
    const post = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 })));
    await expect(setup(post).postVtHashSearch("hash")).resolves.toMatchObject({
      status: 404,
      data: null,
    });
  });
  it("rejects upstream failures so callers can end their loading state", async () => {
    const error = new HttpErrorResponse({ status: 503 });
    const post = vi.fn(() => throwError(() => error));
    await expect(setup(post).postVtHashSearch("hash")).rejects.toBe(error);
  });
});
