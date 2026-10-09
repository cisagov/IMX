import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { MOCK_ENV_PROVIDER } from "src/app/mockServices";
import { TestBed } from "@angular/core/testing";

import { LoggingService } from "./logging.service";

describe("LoggingService", () => {
  let service: LoggingService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [MOCK_ENV_PROVIDER, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(LoggingService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("should be created", () => {
    expect(service).toBeTruthy();
  });

  it("posts the target and structured log as the JSON request body", async () => {
    const url = "https://imx.example/api/logging";
    const log = { action: "save", object_id: "indicator--example", details: { name: "résumé" } };
    const response = { accepted: true };
    const pending = service.sendLog(url, log, "audit");
    const request = http.expectOne({ url, method: "POST" });
    expect(request.request.body).toEqual({ target: "audit", log });
    expect(request.request.headers.get("Content-Type")).toBe("application/json");
    expect(request.request.params.keys()).toEqual([]);
    request.flush(response);
    await expect(pending).resolves.toEqual(response);
  });

  it("rejects when the logging endpoint reports a failure", async () => {
    const url = "https://imx.example/api/logging";
    const pending = service.sendLog(url, { action: "publish" }, "audit");
    const rejected = expect(pending).rejects.toMatchObject({ status: 503 });
    http
      .expectOne({ url, method: "POST" })
      .flush({ detail: "Logging unavailable" }, { status: 503, statusText: "Service Unavailable" });
    await rejected;
  });
});
