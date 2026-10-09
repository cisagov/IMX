import "@angular/compiler";
import { describe, expect, it } from "vitest";
import { BundleComponent } from "./bundle.component";

function component(roots?: unknown) {
  const instance = Object.create(BundleComponent.prototype) as BundleComponent;
  Object.assign(instance, {
    envService: {
      getConfigObj: (_field: string, key: string) =>
        key === "url" ? "https://taxii.example.test/prefix/" : roots,
    },
    stixService: { apiRoots2: [] },
    taxiiService: {
      getSelectedTaxiiServer: () => "ais2",
      getSelectedApiRoot: () => "",
      getSelectedCollection: () => "",
    },
    modalCurrentStep: 2,
    reportName: "Example report",
  });
  return instance;
}

describe("configured AIS catalogs with server publishing", () => {
  it("leaves publishing unavailable when no deployment catalog or selection exists", () => {
    const instance = component();
    expect(instance.apiRootsPublishTo()).toEqual([]);
    expect(instance.isNextDisabled()).toBe(true);
  });

  it("exposes only configured roots with writable collections", () => {
    const instance = component([
      { apiPath: "ingest", title: "Ingest", collections: [{ id: "write", can_write: true }] },
      { apiPath: "read", title: "Read", collections: [{ id: "read", can_write: false }] },
    ]);
    expect(instance.apiRootsPublishTo()).toEqual([
      expect.objectContaining({
        apiPath: "ingest",
        childRoot: "https://taxii.example.test/prefix/ingest/",
      }),
    ]);
  });
});
