import "@angular/compiler";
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
