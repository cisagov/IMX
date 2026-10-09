import "@angular/compiler";
import { describe, expect, it, vi } from "vitest";
import { TaxiiInfoComponent } from "./taxii-info.component";

describe("TAXII server selection", () => {
  it("uses the AIS server type for a PFTE selection", () => {
    const component = Object.create(TaxiiInfoComponent.prototype) as TaxiiInfoComponent;
    const saveConfig = vi.fn();
    Object.assign(component, { taxiiServer: {}, stixService: {}, saveConfig });
    component.updateTaxiiServerSelection("pfte", false);
    expect(component.taxiiServerType).toBe("ais");
    expect(component.taxiiServerSelection).toBe("pfte");
    expect(saveConfig).toHaveBeenCalledWith(false);
  });
});
