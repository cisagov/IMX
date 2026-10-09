import { describe, expect, it } from "vitest";
import { DataSet } from "vis-network/standalone";
import stix2viz from "./stix2viz";

const actor = { id: "threat-actor--a", type: "threat-actor", name: "Example actor" };
const identity = { id: "identity--b", type: "identity", name: "Example organization" };

describe("STIX visualization with vis-network", () => {
  it("keeps explicit relationship endpoints and labels", () => {
    const relation = {
      id: "relationship--r",
      type: "relationship",
      relationship_type: "targets",
      source_ref: actor.id,
      target_ref: identity.id,
    };
    const [nodes, edges, objects] = stix2viz
      .makeModule()
      .makeGraphData(
        JSON.stringify({ type: "bundle", id: "bundle--b", objects: [actor, identity, relation] }),
      );
    expect(nodes).toBeInstanceOf(DataSet);
    expect(nodes.getIds()).toEqual([actor.id, identity.id]);
    expect(edges.get(relation.id)).toMatchObject({
      from: actor.id,
      to: identity.id,
      label: "targets",
    });
    expect(objects.get(actor.id)?.get("name")).toBe(actor.name);
  });

  it("builds embedded references and renders their list view", () => {
    const address = { type: "ipv4-addr", id: "ipv4-addr--ip", value: "192.0.2.1" };
    const domain = {
      type: "domain-name",
      id: "domain-name--host",
      value: "example.test",
      resolves_to_refs: [address.id],
    };
    const module = stix2viz.makeModule();
    const [nodes, edges, objects] = module.makeGraphData([domain, address]);
    expect(edges.length).toBe(1);
    expect(edges.get()[0]).toMatchObject({ from: domain.id, to: address.id, label: "resolves-to" });
    const container = document.createElement("div");
    const view = module.makeListView(container, nodes, edges, objects);
    expect(container.textContent).toContain("example.test");
    expect(container.textContent).toContain("192.0.2.1");
    expect(container.textContent).toContain("resolves-to");
    view.destroy();
    expect(container.childElementCount).toBe(0);
  });

  it("rejects malformed objects before producing graph data", () => {
    expect(() =>
      stix2viz.makeModule().makeGraphData([{ name: "Missing STIX identity" }]),
    ).toThrow();
  });
});
