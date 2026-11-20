import "@angular/compiler";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EnvService } from "../env-service/env.service";
import { TaxiiService } from "../taxii-service/taxii.service";
import { TaxiiQueryService } from "./taxii-query.service";

const MANIFESTS_URL = "/api/taxii/query/manifests";
const GLOBAL_URL = "/api/taxii/query/global";

/** Lets pending promise callbacks and timers run. */
const flushAsync = () => new Promise((resolve) => setTimeout(resolve));

describe("TaxiiQueryService request cancellation", () => {
  let service: TaxiiQueryService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        TaxiiQueryService,
        {
          provide: EnvService,
          useValue: {
            imxServerUrl: "/api",
            getImxServerHttpOptions: () => ({}),
            getConfigObj: () => "",
          },
        },
        {
          provide: TaxiiService,
          useValue: {
            selectedTaxiiServer: "default",
            selectedTaxiiServerUrl: "https://taxii.example/taxii/v2.1-os",
            roots: { root: { url: "https://taxii.example/root/", collections: {} } },
            selectedApiRoot: "",
            selectedCollectionTitle: "",
          },
        },
      ],
    });
    service = TestBed.inject(TaxiiQueryService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it("resolves as usual while the signal has not aborted", async () => {
    const abort = new AbortController();
    const manifests = service.queryStixManifests("?match[id]=a", "root", "col", abort.signal);

    http.expectOne(MANIFESTS_URL).flush({ objects: [] });

    await expect(manifests).resolves.toEqual({ objects: [] });
  });

  it("cancels an in-flight request and leaves its promise unsettled", async () => {
    const abort = new AbortController();
    let settled = false;
    service
      .queryStix(
        { query: "", globalSearchEnabled: true, global: { query: "x", from: 0, size: "10" } },
        abort.signal,
      )
      .then(
        () => (settled = true),
        () => (settled = true),
      );

    const request = http.expectOne(GLOBAL_URL);
    abort.abort();
    await flushAsync();

    expect(request.cancelled).toBe(true);
    expect(settled).toBe(false);
  });

  it("sends nothing when the signal has already aborted", async () => {
    const abort = new AbortController();
    abort.abort();

    service.queryStixManifests("?match[id]=a", "root", "col", abort.signal);
    await flushAsync();

    http.expectNone(MANIFESTS_URL);
  });

  it("stops a loop of sequential requests once the signal aborts", async () => {
    const abort = new AbortController();
    const fetched: string[] = [];

    // Same shape as the global search in TaxiiQueryComponent: one manifest lookup per object.
    void (async () => {
      for (const id of ["a", "b", "c"]) {
        await service.queryStixManifests(`?match[id]=${id}`, "root", "col", abort.signal);
        fetched.push(id);
      }
    })();

    http.expectOne(MANIFESTS_URL).flush({ objects: [] });
    await flushAsync();
    expect(fetched).toEqual(["a"]);

    const second = http.expectOne(MANIFESTS_URL);
    abort.abort();
    await flushAsync();

    expect(second.cancelled).toBe(true);
    expect(fetched).toEqual(["a"]);
    http.expectNone(MANIFESTS_URL);
  });
});
