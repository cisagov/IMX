import "@angular/compiler";
import { provideHttpClient } from "@angular/common/http";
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

    expect(service.getReadableRoots()).toEqual([readRoot]);
    expect(service.getWritableRoots()).toEqual([writeRoot]);
    service.selectRoot(readRoot);
    expect(service.getReadableCollections()).toEqual([readable]);
    expect(service.getWritableCollections()).toEqual([]);
    service.selectRoot(writeRoot);
    expect(service.getReadableCollections()).toEqual([]);
    expect(service.getWritableCollections()).toEqual([writable]);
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
    expect(service.getReadableRoots()).toEqual([root]);
    expect(service.getWritableRoots()).toEqual([root]);
    service.selectRoot(root);
    expect(service.getReadableCollections()).toEqual([collections.read]);
    expect(service.getWritableCollections()).toEqual([collections.write]);
  });
});
