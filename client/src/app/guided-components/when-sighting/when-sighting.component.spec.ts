import "@angular/compiler";
import { describe, expect, it } from "vitest";
import { WhenSightingComponent } from "./when-sighting.component";

describe("sighting time bounds", () => {
  it("does not change the selected timestamps while computing picker bounds", () => {
    const dependencies = [{}, {}] as ConstructorParameters<typeof WhenSightingComponent>;
    const component = new WhenSightingComponent(...dependencies);
    component.startTime = new Date("2026-10-03T10:00:00Z");
    component.endTime = new Date("2026-10-03T11:00:00Z");
    component.selectedTime("startTime");
    component.selectedTime("endTime");
    expect(component.startTime.toISOString()).toBe("2026-10-03T10:00:00.000Z");
    expect(component.endTime.toISOString()).toBe("2026-10-03T11:00:00.000Z");
    expect(component.minDateTime?.toISOString()).toBe("2026-10-03T09:59:59.000Z");
    expect(component.maxDateTime?.toISOString()).toBe("2026-10-03T11:00:01.000Z");
  });
});
