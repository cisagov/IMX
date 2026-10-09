import "@angular/compiler";
import { describe, expect, it } from "vitest";
import { SavedBundlesTableComponent } from "./saved-bundles-table.component";

describe("saved-bundle sorting", () => {
  const component = Object.create(
    SavedBundlesTableComponent.prototype,
  ) as SavedBundlesTableComponent;
  it("orders numeric report IDs and text in the selected direction", () => {
    expect([10, 2, 1].sort((a, b) => component.sortToLowercase(a, b, "asc"))).toEqual([1, 2, 10]);
    expect(["Bravo", "alpha"].sort((a, b) => component.sortToLowercase(a, b, "des"))).toEqual([
      "Bravo",
      "alpha",
    ]);
  });
  it("uses ascending and descending chronological order", () => {
    const earlier = new Date("2025-01-01"),
      later = new Date("2026-01-01");
    expect(component.sortDateAsc(earlier, later)).toBeLessThan(0);
    expect(component.sortDateDes(earlier, later)).toBeGreaterThan(0);
  });
});
