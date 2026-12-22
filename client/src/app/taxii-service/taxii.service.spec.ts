import "@angular/compiler";
import { HttpClient, provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncementService } from "../announcement-service/announcement-service.service";
import { EnvService } from "../env-service/env.service";
import { TaxiiService } from "./taxii.service";

describe("TaxiiService collection permissions", () => {
  let service: TaxiiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        TaxiiService,
        {
          provide: EnvService,
          useValue: { imxServerUrl: "/api", getImxServerHttpOptions: () => ({}) },
        },
        { provide: AnnouncementService, useValue: { show: vi.fn() } },
      ],
    });
    service = TestBed.inject(TaxiiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.removeItem("selectedTaxiiServer");
  });

  it("preserves server permissions when listing roots and selecting collections", async () => {
    const readable = Object.freeze({
      id: "read",
      title: "Read only",
      can_read: true,
      can_write: false,
    });
    const writable = Object.freeze({
      id: "write",
      title: "Write only",
      can_read: false,
      can_write: true,
    });
    const denied = Object.freeze({
      id: "denied",
      title: "Denied",
      can_read: false,
      can_write: false,
    });
    const unspecified = Object.freeze({ id: "unspecified", title: "Unspecified" });
    const readRoot = { title: "Read root", collections: { readable, denied, unspecified } };
    const writeRoot = { title: "Write root", collections: { writable } };
    const deniedRoot = { title: "Denied root", collections: { denied, unspecified } };

    const connected = service.connect("example");
    http.expectOne("/api/taxii/connect").flush({ roots: { readRoot, writeRoot, deniedRoot } });
    await connected;

    expect(service.readableRoots).toEqual([readRoot]);
    expect(service.writableRoots).toEqual([writeRoot]);
    service.selectRoot(readRoot);
    expect(service.readableCollections).toEqual([readable]);
    expect(service.writableCollections).toEqual([]);
    service.selectRoot(writeRoot);
    expect(service.readableCollections).toEqual([]);
    expect(service.writableCollections).toEqual([writable]);
    expect(readable.can_write).toBe(false);
    expect(writable.can_read).toBe(false);
    expect(unspecified).not.toHaveProperty("can_read");
    expect(unspecified).not.toHaveProperty("can_write");
  });

  it("includes a root in both lists when different collections grant each permission", async () => {
    const collections = {
      read: { id: "read", title: "Read", can_read: true, can_write: false },
      write: { id: "write", title: "Write", can_read: false, can_write: true },
    };
    const root = { title: "Mixed root", collections };
    const connected = service.connect("example");
    http.expectOne("/api/taxii/connect").flush({ roots: { root } });
    await connected;
    expect(service.readableRoots).toEqual([root]);
    expect(service.writableRoots).toEqual([root]);
    service.selectRoot(root);
    expect(service.readableCollections).toEqual([collections.read]);
    expect(service.writableCollections).toEqual([collections.write]);
  });
});

describe("TaxiiService root path", () => {
  it("returns the last path segment of an API root URL", () => {
    const service = new TaxiiService({} as EnvService, {} as HttpClient, {} as AnnouncementService);

    expect(service.rootPathFromUrl("https://host/taxii/v2.1-os/api1/")).toBe("api1");
    expect(service.rootPathFromUrl("https://host/taxii/v2.1-os/api1")).toBe("api1");
    expect(service.rootPathFromUrl("/api1/")).toBe("api1");
    expect(service.rootPathFromUrl("")).toBe("");
  });
});

describe("TaxiiService selection reset", () => {
  const collection = { id: "read", title: "Read", can_read: true, can_write: false };
  const root = { title: "Root", collections: { collection } };

  let service: TaxiiService;
  let http: HttpTestingController;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        TaxiiService,
        {
          provide: EnvService,
          useValue: { imxServerUrl: "/api", getImxServerHttpOptions: () => ({}) },
        },
        { provide: AnnouncementService, useValue: { show: vi.fn() } },
      ],
    });
    service = TestBed.inject(TaxiiService);
    http = TestBed.inject(HttpTestingController);

    const connected = service.connect("default");
    http.expectOne("/api/taxii/connect").flush({ roots: { root } });
    await connected;

    service.selectRoot(root);
    service.selectCollection(collection);
  });

  afterEach(() => {
    http.verify();
    localStorage.removeItem("selectedTaxiiServer");
  });

  it("clears the selected API root and collection when going back", () => {
    expect(service.selectedApiRoot).toBe("Root");
    expect(service.selectedCollectionTitle).toBe("Read");

    service.resetSelections();

    expect(service.selectedApiRoot).toBe("");
    expect(service.selectedCollectionTitle).toBeUndefined();
  });

  it("clears the selected API root as soon as another TAXII server is chosen", async () => {
    const connected = service.connect("ais");

    // Cleared before the new server answers, so the old root is never shown as selected.
    expect(service.selectedTaxiiServer).toBe("ais");
    expect(service.selectedApiRoot).toBe("");
    expect(service.selectedCollectionTitle).toBeUndefined();
    expect(service.readableRoots).toEqual([]);

    http.expectOne("/api/taxii/connect").flush({ roots: { root } });
    await connected;

    expect(service.selectedApiRoot).toBe("");
    expect(service.readableRoots).toEqual([root]);
  });

  it("clears the selected API root when connecting to the new server fails", async () => {
    const connected = service.connect("ais");
    http
      .expectOne("/api/taxii/connect")
      .flush({ message: "down" }, { status: 502, statusText: "Bad Gateway" });

    await expect(connected).rejects.toBeTruthy();
    expect(service.selectedApiRoot).toBe("");
    expect(service.readableRoots).toEqual([]);
  });
});
