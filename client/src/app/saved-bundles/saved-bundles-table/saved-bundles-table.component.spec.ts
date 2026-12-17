import "@angular/compiler";
import type { MatDialog } from "@angular/material/dialog";
import type { Router } from "@angular/router";
import type { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { describe, expect, it, vi } from "vitest";
import type { AnnouncementService } from "../../announcement-service/announcement-service.service";
import type { EnvService } from "../../env-service/env.service";
import type { StixService } from "../../stix-service.service";
import type { SavedBundleEvent } from "../../types/saved-bundles";
import type { SavedBundlesService } from "../saved-bundles-service/saved-bundles.service";
import { SavedBundlesTableComponent } from "./saved-bundles-table.component";

interface TableInternals {
  currentSelection: string;
  currentSelectedBundleName: string;
  editingNameText: string;
  searchBundleName(modal: unknown): Promise<void>;
  renameBundle(event: Event, bundle: unknown, modal: unknown): Promise<void>;
}

function setup(existing: unknown, confirmation = "confirm") {
  const findByName = vi.fn().mockResolvedValue(existing);
  const isNameTaken = vi.fn().mockResolvedValue(existing !== undefined);
  const updateSavedBundle = vi.fn().mockResolvedValue({});
  const open = vi.fn(() => ({ result: Promise.resolve(confirmation) }));
  const component = new SavedBundlesTableComponent(
    {} as StixService,
    {} as Router,
    { findByName, isNameTaken, updateSavedBundle } as unknown as SavedBundlesService,
    {} as MatDialog,
    { open } as unknown as NgbModal,
    {} as AnnouncementService,
    {} as EnvService,
  );
  const events: SavedBundleEvent[] = [];
  component.bundleStatus.subscribe((event: SavedBundleEvent) => events.push(event));
  const table = component as unknown as TableInternals;
  table.currentSelection = "alice";
  return { table, events, open, findByName, isNameTaken, updateSavedBundle };
}

describe("saving from the saved bundles table", () => {
  it("asks before overwriting a bundle that already has the name", async () => {
    const existing = { _id: "doc-1", _source: { name: "Report", bundle: "[]" } };
    const { table, events, open, findByName } = setup(existing);
    table.currentSelectedBundleName = "Report";

    await table.searchBundleName("overwrite-modal");
    await Promise.resolve();

    expect(findByName).toHaveBeenCalledWith("Report", "alice");
    expect(open).toHaveBeenCalledWith("overwrite-modal", { centered: true });
    expect(events).toEqual([
      { status: "save", isNew: false, bundle: existing, name: "Report", destination: "profile" },
    ]);
  });

  it("leaves the existing bundle alone when the overwrite is cancelled", async () => {
    const existing = { _id: "doc-1", _source: { name: "Report", bundle: "[]" } };
    const { table, events } = setup(existing, "cancel");
    table.currentSelectedBundleName = "Report";

    await table.searchBundleName("overwrite-modal");
    await Promise.resolve();

    expect(events).toEqual([]);
  });

  it("saves a new bundle without asking when the name is unused", async () => {
    const { table, events, open } = setup(undefined);
    table.currentSelectedBundleName = "Fresh";

    await table.searchBundleName("overwrite-modal");

    expect(open).not.toHaveBeenCalled();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ status: "save", isNew: true, name: "Fresh" });
  });
});

describe("renaming in the saved bundles table", () => {
  it("warns instead of renaming to a name that is already taken", async () => {
    const { table, open, isNameTaken, updateSavedBundle } = setup({ _id: "doc-2" });
    table.editingNameText = "Report";
    const bundle = { _id: "doc-1", _source: { name: "Old", bundle: "[]" } };

    await table.renameBundle(new Event("click"), bundle, "rename-modal");

    expect(isNameTaken).toHaveBeenCalledWith("Report", "alice");
    expect(open).toHaveBeenCalledWith("rename-modal", { centered: true });
    expect(updateSavedBundle).not.toHaveBeenCalled();
    expect(bundle._source.name).toBe("Old");
  });
});
