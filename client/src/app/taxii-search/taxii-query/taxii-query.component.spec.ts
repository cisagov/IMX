import "@angular/compiler";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncementService } from "../../announcement-service/announcement-service.service";
import { EnvService } from "../../env-service/env.service";
import { TaxiiService } from "../../taxii-service/taxii.service";
import { TaxiiQueryComponent } from "./taxii-query.component";

describe("TaxiiQueryComponent bundle import", () => {
  const report = { type: "report", id: "report--1" };
  const indicator = { type: "indicator", id: "indicator--1" };

  let stixService: {
    objectsToLoad: unknown[];
    hasObjectsToLoad: boolean;
    getGuided: () => boolean;
  };
  let router: {
    navigate: ReturnType<typeof vi.fn>;
    createUrlTree: ReturnType<typeof vi.fn>;
    serializeUrl: ReturnType<typeof vi.fn>;
  };
  let queryStix: ReturnType<typeof vi.fn>;
  let component: TaxiiQueryComponent;

  beforeEach(() => {
    stixService = { objectsToLoad: [], hasObjectsToLoad: false, getGuided: () => false };
    router = {
      navigate: vi.fn(),
      createUrlTree: vi.fn((commands: string[]) => commands),
      serializeUrl: vi.fn((tree: string[]) => tree.join("")),
    };
    queryStix = vi.fn();

    // Built without the constructor: these functions only touch the collaborators set here.
    component = Object.create(TaxiiQueryComponent.prototype) as TaxiiQueryComponent;
    Object.assign(component, { stixService, router, queryService: { queryStix } });

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(window, "open").mockImplementation(() => null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem("objects-to-load");
  });

  describe("getObjectsFromID", () => {
    it("fetches the IDs one at a time, in order, and returns the objects found", async () => {
      const inFlight: string[] = [];
      let overlapped = false;
      queryStix.mockImplementation(async ({ query }: { query: string }) => {
        overlapped ||= inFlight.length > 0;
        inFlight.push(query);
        await Promise.resolve();
        inFlight.pop();
        return { objects: [query.includes("report") ? report : indicator] };
      });

      const objects = await component["getObjectsFromID"](["report--1", "indicator--1"]);

      expect(queryStix.mock.calls.map(([args]) => args.query)).toEqual([
        "?match[id]=report--1",
        "?match[id]=indicator--1",
      ]);
      expect(overlapped).toBe(false);
      expect(objects).toEqual([report, indicator]);
    });

    it("skips an ID with no match and an ID whose request fails", async () => {
      queryStix
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce({ status: 500, url: "/api/taxii/query/stix" })
        .mockResolvedValueOnce({ objects: [indicator] });

      const objects = await component["getObjectsFromID"](["missing--1", "broken--1", "ok--1"]);

      expect(objects).toEqual([indicator]);
      expect(console.error).toHaveBeenCalledTimes(1);
    });

    it("keeps going when a request throws before it is sent", async () => {
      queryStix
        .mockImplementationOnce(() => {
          throw new TypeError("no API root selected");
        })
        .mockResolvedValueOnce({ objects: [indicator] });

      const objects = await component["getObjectsFromID"](["broken--1", "ok--1"]);

      expect(objects).toEqual([indicator]);
    });
  });

  describe("loadObjectsInEditor", () => {
    it("opens the bundle editor in a new tab with the objects saved for it to load", () => {
      component["loadObjectsInEditor"]([report, indicator]);

      expect(JSON.parse(localStorage.getItem("objects-to-load") ?? "null")).toEqual([
        report,
        indicator,
      ]);
      expect(window.open).toHaveBeenCalledWith("/bundle", "_blank");
      expect(router.navigate).not.toHaveBeenCalled();
      expect(stixService.objectsToLoad).toEqual([]);
      expect(stixService.hasObjectsToLoad).toBe(false);
    });

    it("navigates to the guided editor and leaves the objects for it when guided mode is on", () => {
      stixService.getGuided = () => true;

      component["loadObjectsInEditor"]([report]);

      expect(router.navigate).toHaveBeenCalledWith(["/guided"], {
        queryParams: { build_review: true },
      });
      expect(window.open).not.toHaveBeenCalled();
      expect(localStorage.getItem("objects-to-load")).toBeNull();
      expect(stixService.objectsToLoad).toEqual([report]);
      expect(stixService.hasObjectsToLoad).toBe(true);
    });

    it("only logs an error when there is nothing to load", () => {
      component["loadObjectsInEditor"]([]);

      expect(console.error).toHaveBeenCalledTimes(1);
      expect(window.open).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(stixService.hasObjectsToLoad).toBe(false);
    });
  });
});

describe("TaxiiQueryComponent search target", () => {
  const alphaRead = { id: "alpha-read", title: "Alpha read", can_read: true, can_write: false };
  const betaWrite = { id: "beta-write", title: "Beta write", can_read: false, can_write: true };
  const betaRead = { id: "beta-read", title: "Beta read", can_read: true, can_write: false };
  const alpha = { title: "Alpha", collections: { alphaRead } };
  const beta = { title: "Beta", collections: { betaWrite, betaRead } };

  let taxiiService: TaxiiService;
  let checkAuth: ReturnType<typeof vi.fn>;
  let queryStix: ReturnType<typeof vi.fn>;
  let component: TaxiiQueryComponent;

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
    taxiiService = TestBed.inject(TaxiiService);
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    const connected = taxiiService.connect("default");
    TestBed.inject(HttpTestingController)
      .expectOne("/api/taxii/connect")
      .flush({ roots: { alpha, beta } });
    await connected;

    // The user arrives on the query view with a root and one of its collections selected.
    taxiiService.selectRoot(alpha);
    taxiiService.selectCollection(alphaRead);

    checkAuth = vi.fn();
    queryStix = vi.fn();

    // Built without the constructor, so the fields these functions use are set by hand.
    component = Object.create(TaxiiQueryComponent.prototype) as TaxiiQueryComponent;
    Object.assign(component, {
      taxiiService,
      envService: { checkAuth },
      queryService: { queryStix },
      globalSearch: false,
      isLoadingStix: false,
      isLoadingStixNext: false,
      objectsQueryResults: [{ type: "indicator", id: "indicator--1", checked: true }],
      exportObjects: [{ type: "indicator", id: "indicator--0" }],
      selectedObjects: ["indicator--1"],
      queryParams: { more: true, next: "page-2", date_added_last: "2026-01-01T00:00:00Z" },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem("selectedTaxiiServer");
  });

  it("allows a search when an API root and a collection are selected", () => {
    expect(component["isQueryDisabled"]()).toBe(false);
  });

  it("switches root without selecting a collection, and blocks searching until one is", () => {
    component["onApiRootChange"]("Beta");

    expect(taxiiService.selectedApiRoot).toBe("Beta");
    expect(taxiiService.readableCollections).toEqual([betaRead]);
    expect(taxiiService.selectedCollectionTitle).toBeUndefined();
    expect(component["isQueryDisabled"]()).toBe(true);

    component["onCollectionChange"](betaRead);

    expect(component["isQueryDisabled"]()).toBe(false);
  });

  it("clears the previous root's results, paging and selection on a root change", () => {
    component["onApiRootChange"]("Beta");

    expect(component["objectsQueryResults"]).toEqual([]);
    expect(component["exportObjects"]).toEqual([]);
    expect(component["selectedObjects"]).toEqual([]);
    expect(component["queryParams"].more).toBe(false);
    expect(component["queryParams"].next).toBe("");
  });

  it("changes nothing for a root that is not in the list", () => {
    component["onApiRootChange"]("Gamma");

    expect(taxiiService.selectedApiRoot).toBe("Alpha");
    expect(taxiiService.selectedCollection).toBe(alphaRead);
    expect(component["objectsQueryResults"]).toHaveLength(1);
  });

  it("does not send a search or load a next page while no collection is selected", async () => {
    component["onApiRootChange"]("Beta");

    await component["getObjects"]();
    component["getNextObjects"]();

    expect(checkAuth).not.toHaveBeenCalled();
    expect(queryStix).not.toHaveBeenCalled();
    expect(component["isLoadingStix"]).toBe(false);
    expect(component["isLoadingStixNext"]).toBe(false);
  });

  it("allows a global search with no API root or collection selected", () => {
    taxiiService.resetSelections();
    expect(component["isQueryDisabled"]()).toBe(true);

    Object.assign(component, { globalSearch: true });

    expect(component["isQueryDisabled"]()).toBe(false);
  });

  it("blocks searching while a search is already running", () => {
    Object.assign(component, { isLoadingStix: true });

    expect(component["isQueryDisabled"]()).toBe(true);
  });
});
