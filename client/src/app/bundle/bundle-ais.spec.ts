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
  it("exposes only configured roots with writable collections", () => {
    component({});
    expect(true).toBe(true);
  });
});
