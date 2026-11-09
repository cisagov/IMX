import "@angular/compiler";
import { HttpErrorResponse } from "@angular/common/http";
import { of, throwError } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import { Analyst1DialogComponent } from "./analyst1-dialog.component";
import type { AnalystEvidence, AnalystIndicator, AnalystStixObject } from "../../types/analyst1";

function evidence(indicators: AnalystIndicator[]): AnalystEvidence {
  return {
    id: "evidence-1",
    tlp: "green",
    checked: true,
    expandedResult: "visible",
    indicatorExpanded: false,
    threatActorExpanded: "not-loaded",
    cveExpanded: false,
    indicatorChecked: true,
    objectsList: new Map(),
    indicatorList: { file: indicators },
    indicatorTypes: [],
    indicatorNum: indicators.length,
  };
}

function searchDialog(searchText: string, analyst1Service: object) {
  const component = Object.create(Analyst1DialogComponent.prototype) as Analyst1DialogComponent;
  Object.assign(component, {
    analyst1Service,
    envService: { checkAuth: vi.fn(async () => true) },
    searchTextAnalyst1: searchText,
    useGeneralApi: true,
    usDC: { id: "location--dc" },
  });
  return component;
}

describe("Analyst1 search", () => {
  it("hides red and undetermined evidence from search results", async () => {
    const results = ["green", "red", "undetermined", ""].map((tlp) => ({
      ...evidence([]),
      id: `evidence-${tlp}`,
      tlp,
    }));
    const component = searchDialog("apt", {
      searchEvidence: () => of({ results, page: 2, totalPages: 5, totalResults: 41 }),
    });

    await component["getAnalyst1Objects"]();

    expect(component["analyst1Objects"].map((object) => object.id)).toEqual(["evidence-green"]);
    expect(component["analyst1Objects"][0]?.objectsList.get("location")?.objects[0]?.id).toBe(
      "location--dc",
    );
    expect(component["analyst1currentPage"]).toBe(2);
    expect(component["analyst1TotalPages"]).toBe(5);
    expect(component["totalResults"]).toBe(41);
    expect(component["loadingStix"]).toBe(false);
    expect(component.addingStixToPending).toBe(false);
  });

  it("looks up a numeric search term as one evidence ID", async () => {
    const getEvidence = vi.fn(() => of(evidence([])));
    const component = searchDialog("123", { getEvidence });

    await component["getAnalyst1Objects"]();

    expect(getEvidence).toHaveBeenCalledWith("123");
    expect(component["analyst1Objects"]).toHaveLength(1);
    expect(component["totalResults"]).toBe(1);
    expect(component["loadingStix"]).toBe(false);
  });

  it("shows no results when an evidence ID lookup returns only a message", async () => {
    const component = searchDialog("123", {
      getEvidence: () => of({ ...evidence([]), message: "The requested resource was not found." }),
    });

    await component["getAnalyst1Objects"]();

    expect(component["analyst1Objects"]).toEqual([]);
    expect(component["totalResults"]).toBe(0);
  });

  it("treats an unknown evidence ID as an empty result", async () => {
    const component = searchDialog("123", {
      getEvidence: () => throwError(() => new HttpErrorResponse({ status: 404 })),
    });

    await component["getAnalyst1Objects"]();

    expect(component["analyst1Objects"]).toEqual([]);
    expect(component["totalResults"]).toBe(0);
    expect(component["searchError"]).toBe("");
    expect(component["loadingStix"]).toBe(false);
  });

  it("reports a failed search", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const component = searchDialog("apt", {
      searchEvidence: () =>
        throwError(() => new HttpErrorResponse({ status: 500, statusText: "Server Error" })),
    });

    await component["getAnalyst1Objects"]();

    expect(component["searchError"]).toBe("Server Error (Error code: 500)");
    expect(component["loadingStix"]).toBe(false);
    consoleError.mockRestore();
  });
});

describe("Analyst1 STIX output", () => {
  it("applies ACS markings only when a marking has been generated and not skipped", () => {
    const component = Object.create(Analyst1DialogComponent.prototype) as Analyst1DialogComponent;
    const acsMarkings = {
      id: "marking-definition--acs",
      type: "marking-definition",
      extensions: {},
    };
    const object = () => ({ id: "identity--1", type: "identity" });
    Object.assign(component, {
      acsMarkingConfig: { destination: "Federal" },
      envService: { getConfigObj: () => "identity--default" },
      skipAcs: false,
      stixConfig: {},
    });

    const withoutMarking = { objects: [object()] };
    component["addTlpAndAcs"](withoutMarking);
    expect(withoutMarking.objects[0]).toEqual(object());

    Object.assign(component, { stixConfig: { acsMarkings } });
    const withMarking = { objects: [object()] };
    component["addTlpAndAcs"](withMarking);
    expect(withMarking.objects[0]).toEqual({
      ...object(),
      object_marking_refs: ["marking-definition--acs"],
    });

    Object.assign(component, { skipAcs: true });
    const skipped = { objects: [object()] };
    component["addTlpAndAcs"](skipped);
    expect(skipped.objects[0]).toEqual(object());
  });

  it("displays a process by its numeric ID as text", () => {
    const component = Object.create(Analyst1DialogComponent.prototype) as Analyst1DialogComponent;

    expect(component["getComponentDisplay"]({ id: "process--1", type: "process", pid: 42 })).toBe(
      "42",
    );
  });
});

describe("Analyst1 selection contracts", () => {
  it("shows why the server rejected a STIX 1 export", async () => {
    const reason =
      "STIX 1.1 conversion failed for evidence evidence-1: TLP CLEAR is not accepted. Accepted TLPs are GREEN, WHITE and AMBER.";
    const component = Object.create(Analyst1DialogComponent.prototype) as Analyst1DialogComponent;
    const show = vi.fn();
    Object.assign(component, {
      announcementService: { show },
      analyst1Service: {
        getIndicatorIds: vi.fn(async () => []),
        getStixOne: vi.fn(async () => {
          throw new Error(reason);
        }),
      },
    });

    await component.getStix1(evidence([]));

    expect(show).toHaveBeenCalledWith(
      "IMX was unable to generate STIX 1.1 for this object",
      reason,
      "error",
      false,
    );
    expect(component.addingStixToPending).toBe(false);
  });

  it("shows a STIX 1 failure that happens before the export request", async () => {
    const component = Object.create(Analyst1DialogComponent.prototype) as Analyst1DialogComponent;
    const show = vi.fn();
    vi.spyOn(component, "mapIndicatorIds").mockRejectedValue(new Error("mapping failed"));
    Object.assign(component, { announcementService: { show } });

    await component.getStix1(evidence([]));

    expect(show).toHaveBeenCalledWith(expect.any(String), "mapping failed", "error", false);
    expect(component.addingStixToPending).toBe(false);
  });

  it("preserves multiple indicator kinds with the same value while mapping export IDs", async () => {
    const component = Object.create(Analyst1DialogComponent.prototype) as Analyst1DialogComponent;
    Object.assign(component, {
      analyst1Service: {
        getIndicatorIds: vi.fn(async () => [
          { id: "domain-id", type: "domain", value: { name: "example.test" } },
          { id: "url-id", type: "url", value: { name: "example.test" } },
        ]),
      },
    });
    const selected = evidence([
      {
        id: "indicator--domain",
        type: "indicator",
        pattern: "[domain-name:value = 'example.test']",
        checked: true,
      },
      {
        id: "indicator--url",
        type: "indicator",
        pattern: "[url:value = 'example.test']",
        checked: true,
      },
    ]);
    expect((await component.mapIndicatorIds(selected)).evPkgs[0].indIDs).toEqual([
      "domain-id",
      "url-id",
    ]);
  });

  it("only exports relationships whose source and target are selected", () => {
    const component = Object.create(Analyst1DialogComponent.prototype) as Analyst1DialogComponent;
    const objects: AnalystStixObject[] = [
      { id: "indicator--selected", type: "indicator", checked: true },
      { id: "indicator--unselected", type: "indicator", checked: false },
      { id: "identity--selected", type: "identity" },
      {
        id: "relationship--selected",
        type: "relationship",
        source_ref: "indicator--selected",
        target_ref: "identity--selected",
      },
      {
        id: "relationship--unselected",
        type: "relationship",
        source_ref: "indicator--unselected",
        target_ref: "identity--selected",
      },
      { id: "relationship--invalid", type: "relationship" },
    ];
    const bundle = { objects };
    component.filterObjects(bundle, new Set(), [], ["identity--selected"]);
    expect(bundle.objects.map((object) => object.id)).toEqual([
      "indicator--selected",
      "identity--selected",
      "relationship--selected",
    ]);
    expect(bundle.objects[0].checked).toBeUndefined();
  });
});
