import "@angular/compiler";
import { describe, expect, it, vi } from "vitest";
import { DataSet } from "vis-network/standalone";
import { StixViewerComponent } from "./stix-viewer.component";
import type { GraphEdge, StixContent } from "./stix2viz/stix2viz/types";

describe("STIX viewer", () => {
  it("retains marking and external references when rendering an object repeatedly", () => {
    const component = new StixViewerComponent(
      {} as ConstructorParameters<typeof StixViewerComponent>[0],
    );
    const content: StixContent = new Map<string, unknown>([
      ["id", "identity--a"],
      ["type", "identity"],
      ["name", "Example"],
      ["object_marking_refs", ["marking-definition--a"]],
      ["external_references", [new Map([["source_name", "test"]])]],
    ]);
    const edges = new DataSet<GraphEdge>();
    const objects = new Map([["identity--a", content]]);
    const render = () =>
      component
        .stixObjectContentToDOMNodes(content, edges, objects, true)
        .map((node) => node.textContent)
        .join("");
    const first = render();
    expect(render()).toBe(first);
    expect(content.has("object_marking_refs")).toBe(true);
    expect(content.has("external_references")).toBe(true);
    expect(first).toContain("marking-definition--a");
  });

  it("destroys the visualization and unregisters the same screen handler", () => {
    const component = new StixViewerComponent(
      {} as ConstructorParameters<typeof StixViewerComponent>[0],
    );
    const destroy = vi.fn();
    component.view = {
      destroy,
      selectNode: vi.fn(),
      toggleStixType: vi.fn(),
      legendData: [new Map(), ""],
    };
    const remove = vi.spyOn(document, "removeEventListener");
    component.ngOnDestroy();
    expect(destroy).toHaveBeenCalledOnce();
    const callbacks = remove.mock.calls
      .filter(([name]) => name.endsWith("fullscreenchange"))
      .map(([, handler]) => handler);
    expect(new Set(callbacks).size).toBe(1);
    remove.mockRestore();
  });
});
