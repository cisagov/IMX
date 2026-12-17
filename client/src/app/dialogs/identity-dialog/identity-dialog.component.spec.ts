import { beforeEach, describe, expect, it, vi } from "vitest";
import { IdentityDialogComponent } from "./identity-dialog.component";

describe("IdentityDialogComponent", () => {
  let component: IdentityDialogComponent;
  const identities = [
    { id: "identity--a", name: "Alpha" },
    { id: "identity--b", name: "Beta" },
  ];

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("identities", JSON.stringify({ arr: identities }));
    const dependencies = [
      { close: vi.fn() },
      { getConfigObj: () => "identity--default" },
      {},
      {},
    ] as unknown as ConstructorParameters<typeof IdentityDialogComponent>;
    component = new IdentityDialogComponent(...dependencies);
    component.ngOnInit();
  });

  it("loads saved identities and the configured default", () => {
    expect(component["filteredStoredIdentities"]).toEqual(identities);
    expect(component["cisaId"]).toBe("identity--default");
    expect(component["openNewWindow"]).toBe(false);
  });

  it("filters by name without changing the saved list", () => {
    component["searchText"] = "ALPHA";
    component["filterIdentities"]();
    expect(component["filteredStoredIdentities"]).toEqual([identities[0]]);
    expect(component["storedIdentities"]?.arr).toEqual(identities);
  });

  it("persists and recognizes the selected identity", () => {
    component["setMainIdentity"]("identity--b");
    expect(component["compareIdentity"]("identity--b")).toBe(true);
    expect(component["compareIdentity"]("identity--a")).toBe(false);
  });
});
