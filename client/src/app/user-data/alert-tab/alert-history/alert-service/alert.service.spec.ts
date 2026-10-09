import "@angular/compiler";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EnvService } from "@app/env-service/env.service";
import { StixService } from "@app/stix-service.service";
import type { AlertHit } from "@app/types/alerts";
import { AlertService } from "./alert.service";

describe("alert API contracts", () => {
  let service: AlertService;
  let http: HttpTestingController;
  const hit: AlertHit = {
    _id: "alert-1",
    _source: {
      query: { type: "indicator", apiRoot: "root", collectionID: "collection" },
      hits: 2,
      read: false,
    },
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AlertService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it("requests a page through query parameters and returns the alert hits", async () => {
    const result = { total: { value: 1 }, hits: [hit] };
    const pending = service.getAlerts(2, "created");
    const request = http.expectOne(
      (req) => req.url === `${TestBed.inject(EnvService).imxServerUrl}/alerts`,
    );
    expect(request.request.method).toBe("GET");
    expect(request.request.params.get("sort_key")).toBe("created");
    expect(request.request.params.get("from_")).toBe("15");
    expect(request.request.params.get("size")).toBe("15");
    request.flush(result);
    await expect(pending).resolves.toEqual(result);
  });

  it("unwraps the unread search response for the STIX notification count", async () => {
    const stix = Object.create(StixService.prototype) as StixService;
    Object.assign(stix, { alertService: service, unreadAlerts: 0, loadingAlerts: false });
    const pending = stix.getUnreadAlerts();
    const request = http.expectOne(`${TestBed.inject(EnvService).imxServerUrl}/alerts/unread`);
    request.flush({ hits: { total: { value: 2 }, hits: [hit] } });
    await pending;
    expect(stix.unreadAlerts).toBe(2);
    expect(stix.loadingAlerts).toBe(false);
  });

  it("updates an alert using the document identifier and source", async () => {
    const pending = service.updateAlert(hit);
    const request = http.expectOne(`${TestBed.inject(EnvService).imxServerUrl}/alerts`);
    expect(request.request.method).toBe("PUT");
    expect(request.request.body).toEqual({ doc: hit._source, doc_id: hit._id });
    request.flush({ data: { result: "updated" } });
    await expect(pending).resolves.toEqual({ data: { result: "updated" } });
  });

  it("rejects unread failures so callers can handle an unavailable API", async () => {
    const pending = service.getUnreadAlerts();
    const rejected = expect(pending).rejects.toMatchObject({ status: 503 });
    http
      .expectOne(`${TestBed.inject(EnvService).imxServerUrl}/alerts/unread`)
      .flush("unavailable", { status: 503, statusText: "Unavailable" });
    await rejected;
  });
});
