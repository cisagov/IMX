import { describe, expect, it, vi } from "vitest";
import { fetchStixObjects } from "./query-types";

describe("fetchStixObjects", () => {
  it("waits for each response and preserves the requested selection", async () => {
    const ids = ["identity--first", "indicator--second"];
    const load = vi.fn(async (id: string) => {
      await Promise.resolve();
      return { objects: [{ id, type: id.split("--")[0] }] };
    });
    const objects = await fetchStixObjects(ids, load, vi.fn());
    expect(objects.map((object) => object.id)).toEqual(ids);
    expect(ids).toEqual(["identity--first", "indicator--second"]);
  });

  it("continues after a failed request and rejects malformed objects", async () => {
    const failure = new Error("unavailable");
    const onError = vi.fn();
    const load = vi.fn(async (id: string) => {
      if (id === "failed") throw failure;
      if (id === "invalid") return { objects: [{ id: 1 }, null] };
      return { objects: [{ id, type: "identity" }] };
    });
    expect(await fetchStixObjects(["failed", "invalid", "identity--ok"], load, onError)).toEqual([
      { id: "identity--ok", type: "identity" },
    ]);
    expect(onError).toHaveBeenCalledWith("failed", failure);
  });
});
