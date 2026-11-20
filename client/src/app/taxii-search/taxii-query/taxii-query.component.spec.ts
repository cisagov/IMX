import "@angular/compiler";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
