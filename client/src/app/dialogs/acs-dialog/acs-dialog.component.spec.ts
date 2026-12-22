import "@angular/compiler";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { MatAutocompleteModule } from "@angular/material/autocomplete";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AcsDialogComponent } from "./acs-dialog.component";
import type { EnvService } from "../../env-service/env.service";
import type { StixService } from "../../stix-service.service";
import type { TaxiiService } from "../../taxii-service/taxii.service";
import type { StixObject } from "../../types/stix";
import { TLP20_OPTIONS } from "../../tlpMarkingDef";

function createComponent(objects: StixObject[] = []) {
  const close = vi.fn();
  const records = objects.map((object, index) => ({ index, object }));
  const bulkPut = vi.fn(async () => undefined);
  const service = {
    addComponent: vi.fn(async () => undefined),
    removeComponent: vi.fn(async () => undefined),
    getTlpOptions: () => TLP20_OPTIONS.map((marking) => ({ value: marking.id })),
    determineAcs: () => "Federal",
    acsMarkings: {},
    bundle: { objects: [] as StixObject[] },
    customObjects: [] as StixObject[],
    db: { imxCache: { orderBy: () => ({ toArray: async () => records }), bulkPut } },
  };
  return {
    component: new AcsDialogComponent(
      { close } as unknown as NgbActiveModal,
      service as unknown as StixService,
      { selectedTaxiiServer: "default" } as unknown as TaxiiService,
      { getConfigObj: () => "identity--default" } as unknown as EnvService,
      {} as MatAutocompleteModule,
    ),
    close,
    bulkPut,
    service,
  };
}

beforeEach(() => localStorage.clear());

describe("ACS marking contracts", () => {
  it("adds the selected TLP marking ID to reports instead of an undefined reference", async () => {
    const report: StixObject = {
      type: "report",
      id: "report--one",
      object_refs: ["indicator--one"],
    };
    const { component, close, bulkPut } = createComponent([report]);
    component["acsMarkingConfig"].destination = "Federal, Public (TLP:GREEN)";
    const marking = {
      type: "marking-definition",
      id: "marking-definition--acs",
      extensions: {
        "extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce": { control_set: {} },
      },
    };
    await component["applyAcs"](marking);
    const green = TLP20_OPTIONS.find((item) => item.name === "TLP:GREEN");
    expect(report.object_refs).toEqual(["indicator--one", green?.id]);
    expect(report.object_marking_refs).toEqual([marking.id, green?.id]);
    expect(bulkPut).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledWith({ acs: marking, tlp: "TLP:GREEN" });
    expect(component["isLoading"]).toBe(false);
  });

  it("recovers from malformed stored ACS without leaving the editor uninitialized", () => {
    localStorage.setItem("user-acs", "invalid JSON");
    const { component } = createComponent();
    expect(() => component["prepopulateAcsForm"]()).not.toThrow();
    expect(component["acsMarkingConfig"].classification).toBe("U");
    expect(component["acsMarkingConfig"].access_privilege_list).toHaveLength(1);
  });

  it("opens from the editor when no custom ACS object is passed", () => {
    const { component } = createComponent();
    component.customAcs = null as never;
    expect(() => component["prepopulateAcsForm"]()).not.toThrow();
    expect(component["acsMarkingConfig"].classification).toBe("U");
  });

  it("refreshes the in-memory bundle so the new marking shows without a reload", async () => {
    const indicator: StixObject = { type: "indicator", id: "indicator--one" };
    const { component, service } = createComponent([indicator]);
    component["acsMarkingConfig"].destination = "Federal";
    const marking = {
      type: "marking-definition",
      id: "marking-definition--acs",
      extensions: {
        "extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce": { control_set: {} },
      },
    };
    await component["applyAcs"](marking);
    expect(service.bundle.objects).toEqual([{ ...indicator, object_marking_refs: [marking.id] }]);
  });
});
