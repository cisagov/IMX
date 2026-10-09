import "@angular/compiler";
import { describe, expect, it, vi } from "vitest";
import { GuidedService } from "./guided.service";

function serviceFixture() {
  const service = Object.create(GuidedService.prototype) as GuidedService;
  const addComponent = vi.fn().mockResolvedValue(undefined);
  Object.assign(service, {
    envService: { getConfigObj: () => "identity--creator" },
    stixService: { addComponent, getUUIDFrIdContributingProperties: () => "generated" },
    currentReport: { object_refs: [] },
    cart: {},
  });
  return { service, addComponent };
}

describe("guided object persistence", () => {
  it("rejects mismatched object and type arrays before saving", async () => {
    const { service, addComponent } = serviceFixture();
    await expect(service.addComponents(["identity"], [])).rejects.toThrow("matching STIX type");
    expect(addComponent).not.toHaveBeenCalled();
  });

  it("propagates persistence failures to the caller", async () => {
    const { service, addComponent } = serviceFixture();
    addComponent.mockRejectedValueOnce(new Error("Database unavailable"));
    await expect(
      service.addComponents(["identity"], [{ type: "identity", name: "Example" }]),
    ).rejects.toThrow("Database unavailable");
  });

  it("rejects incomplete relationship batches before saving", async () => {
    const { service, addComponent } = serviceFixture();
    await expect(
      service.createRelationshipObjects(["targets"], ["identity--a"], []),
    ).rejects.toThrow("source, and target");
    expect(addComponent).not.toHaveBeenCalled();
  });

  it("completes an incident update when no incident exists", async () => {
    const { service, addComponent } = serviceFixture();
    await expect(service.updateIncident()).resolves.toBe("false");
    expect(addComponent).not.toHaveBeenCalled();
  });

  it("removes editor-only fields while retaining false and zero values", () => {
    const { service } = serviceFixture();
    const input = {
      type: "file",
      alignment: "Benign",
      size: 0,
      defanged: false,
      description: "",
      timeZone: "UTC",
    };
    expect(service.cleanItem(input)).toEqual({ type: "file", size: 0, defanged: false });
    expect(input.alignment).toBe("Benign");
  });
});
