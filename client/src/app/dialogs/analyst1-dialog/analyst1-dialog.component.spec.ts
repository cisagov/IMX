import "@angular/compiler";
import { describe, expect, it, vi } from "vitest";
import { HttpErrorResponse } from "@angular/common/http";
import { of, throwError } from "rxjs";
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
  it("requests STIX 1 XML from the IMX server after checking the session", async () => {
    const component = Object.create(Analyst1DialogComponent.prototype) as Analyst1DialogComponent;
    const checkAuth = vi.fn(async () => true);
    const post = vi.fn(() => of("<stix/>"));
    Object.assign(component, {
      envService: {
        imxServerUrl: "https://imx.example/api",
        checkAuth,
        getImxServerHttpOptions: () => ({ headers: {} }),
      },
      httpClient: { post },
    });
    const evidencePackage = {
      evPkgs: [{ evID: "evidence-1", indIDs: ["indicator-1"] }],
      forExport: true,
    };

    await expect(component.getStixOne(evidencePackage)).resolves.toBe("<stix/>");
    expect(checkAuth).toHaveBeenCalledWith("/bundle");
    expect(post).toHaveBeenCalledWith(
      "https://imx.example/api/get-stix-one",
      evidencePackage,
      expect.objectContaining({ responseType: "text" }),
    );
  });

  it("shows why the server rejected a STIX 1 export", async () => {
    const reason =
      "STIX 1.1 conversion failed for evidence evidence-1: TLP CLEAR is not accepted. Accepted TLPs are GREEN, WHITE and AMBER.";
    const component = Object.create(Analyst1DialogComponent.prototype) as Analyst1DialogComponent;
    const show = vi.fn();
    vi.spyOn(component, "getIndicatorIds").mockResolvedValue([]);
    Object.assign(component, {
      envService: {
        imxServerUrl: "https://imx.example/api",
        checkAuth: vi.fn(async () => true),
        getImxServerHttpOptions: () => ({ headers: {} }),
      },
      announcementService: { show },
      httpClient: {
        post: () =>
          throwError(
            () =>
              new HttpErrorResponse({
                status: 400,
                statusText: "Bad Request",
                error: JSON.stringify({ status_code: 400, message: reason }),
              }),
          ),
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
    vi.spyOn(component, "getIndicatorIds").mockResolvedValue([
      { id: "domain-id", type: "domain", value: { name: "example.test" } },
      { id: "url-id", type: "url", value: { name: "example.test" } },
    ]);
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
