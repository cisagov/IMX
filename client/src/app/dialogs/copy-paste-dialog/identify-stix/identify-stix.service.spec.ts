import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EnvService } from "src/app/env-service/env.service";
import { IdentifyStixService } from "./identify-stix.service";

describe("IdentifyStixService", () => {
  let service: IdentifyStixService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: EnvService,
          useValue: {
            imxServerUrl: "http://localhost:8080",
          },
        },
      ],
    });
    service = TestBed.inject(IdentifyStixService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it.each([
    ["postIdentifyStix", "/identify-stix"],
    ["postIdentifyStixVirusTotal", "/identify-stix-vt"],
  ] as const)("sends session-authenticated JSON with %s", async (method, path) => {
    const result = service[method]("sample text");
    const request = http.expectOne(`http://localhost:8080${path}`);
    expect(request.request.method).toBe("POST");
    expect(request.request.body).toEqual({ text: "sample text" });
    expect(request.request.headers.has("Authorization")).toBe(false);
    expect(request.request.headers.get("Content-Type")).toBe("application/json");
    request.flush({ objects: [] });
    await expect(result).resolves.toEqual({ objects: [] });
  });

  it("lets the browser set the multipart boundary after a JSON request", async () => {
    const first = service.postIdentifyStix("text");
    http.expectOne("http://localhost:8080/identify-stix").flush({ objects: [] });
    await first;
    const body = new FormData();
    body.append("file", new Blob(["data"]), "test.txt");
    const result = service.postIdentifyStixFile(body, "test.txt");
    const request = http.expectOne("http://localhost:8080/identify-stix-file/test.txt");
    expect(request.request.method).toBe("PUT");
    expect(request.request.body).toBe(body);
    expect(request.request.headers.has("Content-Type")).toBe(false);
    request.flush({ objects: [] });
    await expect(result).resolves.toEqual({ objects: [] });
  });
  it("encodes upload filenames and sends passwords without changing the caller's form", async () => {
    const body = new FormData();
    const filename = "report #1 & notes.pdf";
    body.append("file", new File(["data"], filename));
    const result = service.postIdentifyStixFile(body, filename, "document-password");
    const request = http.expectOne(
      "http://localhost:8080/identify-stix-file/report%20%231%20%26%20notes.pdf",
    );
    expect(request.request.body.get("file").name).toBe(filename);
    expect(request.request.body.get("password")).toBe("document-password");
    expect(body.has("password")).toBe(false);
    expect(request.request.headers.has("Content-Type")).toBe(false);
    request.flush({ objects: [] });
    await expect(result).resolves.toEqual({ objects: [] });
  });

  it("preserves the server's decryption guidance from an HTTP error", async () => {
    const result = service.postIdentifyStixFile(new FormData(), "report.pdf");
    http.expectOne("http://localhost:8080/identify-stix-file/report.pdf").flush(
      {
        error: true,
        status_code: 400,
        message: "The PDF password is incorrect.",
        request_id: "request-id",
      },
      { status: 400, statusText: "Bad Request" },
    );
    await expect(result).resolves.toEqual({
      status: 400,
      message: "The PDF password is incorrect.",
    });
  });
});
