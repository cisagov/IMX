import "@angular/compiler";
import { describe, expect, it, vi } from "vitest";
import { TaxiiInfoComponent } from "./taxii-info.component";

describe("TAXII server selection", () => {
  it("uses the AIS server type for a PFTE selection", () => {
    const component = Object.create(TaxiiInfoComponent.prototype) as TaxiiInfoComponent;
    const saveConfig = vi.fn();
    Object.assign(component, { taxiiServer: {}, stixService: {}, saveConfig });
    expect(saveConfig).toHaveBeenCalledWith(false);
  });
});
