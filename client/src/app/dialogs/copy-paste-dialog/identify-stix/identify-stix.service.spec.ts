import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EnvService } from "src/app/env-service/env.service";
import { IdentifyStixService } from "./identify-stix.service";

describe("IdentifyStixService", () => {
  let service: IdentifyStixService;
  let http: HttpTestingController;
  let config: Record<string, unknown>;

  beforeEach(() => {
    config = {};
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: EnvService,
          useValue: {
            imxServerUrl: "http://localhost:8080",
            getConfig: (field: string) => config[field],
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

  it("resolves an aborted request without waiting for the server", async () => {
    const controller = new AbortController();
    const result = service.postIdentifyStix("text", controller.signal);
    const request = http.expectOne("http://localhost:8080/identify-stix");
    controller.abort();
    await expect(result).resolves.toEqual({ aborted: true });
    expect(request.cancelled).toBe(true);
  });

  describe("validateUploadSize", () => {
    const fileOfSize = (name: string, size: number) => {
      const file = new File([""], name);
      Object.defineProperty(file, "size", { value: size });
      return file;
    };

    it("allows files at the limit for their type", () => {
      expect(service.validateUploadSize(fileOfSize("a.log", service.maxTextBytes))).toBeNull();
      expect(service.validateUploadSize(fileOfSize("a.PDF", service.maxBinaryBytes))).toBeNull();
    });

    it("rejects files over the limit for their type", () => {
      expect(service.validateUploadSize(fileOfSize("a.txt", service.maxTextBytes + 1))).toBe(
        "a.txt is 251 MB. The maximum for text files is 250 MB.",
      );
      expect(service.validateUploadSize(fileOfSize("a.docx", service.maxBinaryBytes + 1))).toBe(
        "a.docx is 51 MB. The maximum for PDF/Office/RTF files is 50 MB.",
      );
    });

    it("uses the limits from the server config", () => {
      config = { max_text_upload_size: 100 * 1024 * 1024, max_upload_size: 20 * 1024 * 1024 };
      expect(service.validateUploadSize(fileOfSize("a.txt", 100 * 1024 * 1024 + 1))).toBe(
        "a.txt is 101 MB. The maximum for text files is 100 MB.",
      );
      expect(service.validateUploadSize(fileOfSize("a.pdf", 20 * 1024 * 1024 + 1))).toBe(
        "a.pdf is 21 MB. The maximum for PDF/Office/RTF files is 20 MB.",
      );
    });
  });

  describe("postIdentifyStixChunked", () => {
    const ip = (n: number) => ({ id: `ipv4-addr--${n}`, type: "ipv4-addr", value: `192.0.2.${n}` });

    it("sends newline-aligned chunks unchanged and merges results by id", async () => {
      const lines = [
        "[file:name = 'report\\'s.exe']\n",
        "C:\\new\\report.exe\n",
        'say "hi"\tthere',
      ];
      const file = new File([lines.join("")], "report.txt");
      const post = vi
        .spyOn(service, "postIdentifyStix")
        .mockResolvedValueOnce({ objects: [ip(1)] })
        .mockResolvedValueOnce({ objects: [ip(1), ip(2)] });
      const progress: number[] = [];

      const result = await service.postIdentifyStixChunked(
        file,
        (p) => progress.push(p),
        undefined,
        false,
        32,
      );

      // The first line fills a chunk on its own; the last two fit together in the second
      expect(post.mock.calls.map(([text]) => text)).toEqual([lines[0], lines[1] + lines[2]]);
      expect(result).toEqual({ objects: [ip(1), ip(2)] });
      expect(progress.at(-1)).toBe(100);
    });

    it("stops reading once the object limit is reached", async () => {
      const file = new File(["a\nb\nc\n"], "big.txt");
      const objects = Array.from({ length: IdentifyStixService.MAX_OBJECTS }, (_, i) => ip(i));
      const post = vi.spyOn(service, "postIdentifyStix").mockResolvedValue({ objects });

      const result = await service.postIdentifyStixChunked(file, undefined, undefined, false, 2);

      expect(post).toHaveBeenCalledTimes(1);
      expect(result.truncated).toBe(true);
      expect(result.objects.length).toBe(IdentifyStixService.MAX_OBJECTS);
      expect(result.percentRead).toBe(33);
    });

    it("groups IOCs by type when over the object limit with groupOverLimit", async () => {
      const file = new File(["a\nb\n"], "big.txt");
      const objects = Array.from({ length: IdentifyStixService.MAX_OBJECTS + 1 }, (_, i) => ip(i));
      vi.spyOn(service, "postIdentifyStix")
        .mockResolvedValueOnce({ objects })
        .mockResolvedValueOnce({
          objects: [{ id: "url--1", type: "url", value: "http://a.example" }],
        });

      const result = await service.postIdentifyStixChunked(file, undefined, undefined, true, 2);

      expect(result.overLimit).toBe(true);
      expect(result.iocsByType.get("ipv4-addr").size).toBe(IdentifyStixService.MAX_OBJECTS + 1);
      expect([...result.iocsByType.get("url").values()]).toEqual(["http://a.example"]);
    });

    it("returns the first error result", async () => {
      const file = new File(["a\nb\n"], "report.txt");
      const error = { status: 413, message: "Text exceeds the extraction character limit" };
      const post = vi.spyOn(service, "postIdentifyStix").mockResolvedValue(error);

      await expect(
        service.postIdentifyStixChunked(file, undefined, undefined, false, 2),
      ).resolves.toBe(error);
      expect(post).toHaveBeenCalledTimes(1);
    });

    it("stops when aborted", async () => {
      const file = new File(["a\nb\n"], "report.txt");
      const controller = new AbortController();
      const post = vi.spyOn(service, "postIdentifyStix").mockImplementation(async () => {
        controller.abort();
        return { objects: [] };
      });

      const result = await service.postIdentifyStixChunked(
        file,
        undefined,
        controller.signal,
        false,
        2,
      );

      expect(result).toEqual({ aborted: true });
      expect(post).toHaveBeenCalledTimes(1);
    });
  });

  it("dedupes by value and drops files already covered by a named file with hashes", () => {
    const named = { id: "file--1", type: "file", name: "a.exe", hashes: { MD5: "ABC" } };
    const objects = [
      { id: "domain-name--1", type: "domain-name", value: "Example.com" },
      { id: "domain-name--2", type: "domain-name", value: "example.com" },
      named,
      { id: "file--2", type: "file", name: "A.EXE" },
      { id: "file--3", type: "file", hashes: { MD5: "abc" } },
      { id: "file--4", type: "file", name: "a.exe", hashes: { MD5: "def" } },
    ];

    expect(service.dedupeObjects(objects).map((obj) => obj.id)).toEqual([
      "domain-name--1",
      "file--1",
      "file--4",
    ]);
  });

  it("groups IOCs by type, keeping file names and hashes", () => {
    const grouped = service.groupIocsByType([
      { id: "url--1", type: "url", value: "http://a.example" },
      { id: "url--2", type: "url", value: "http://a.example" },
      { id: "file--1", type: "file", hashes: { MD5: "abc" } },
    ]);

    expect([...grouped.get("url")!.values()]).toEqual(["http://a.example"]);
    expect([...grouped.get("file")!.values()]).toEqual([{ hashes: { MD5: "abc" } }]);
  });
});
