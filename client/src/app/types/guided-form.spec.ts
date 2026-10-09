import "@angular/compiler";
import { describe, expect, it } from "vitest";
import { Artifact } from "../models/artifact";
import type { StixService } from "../stix-service.service";
import { serializeFormModel } from "./guided-form";

describe("serializeFormModel", () => {
  it("serializes extension rows without replacing the editor array", () => {
    const model = new Artifact({} as StixService);
    model.id = "artifact--example";
    model.type = "artifact";
    const row = { "archive-ext": { contains_refs: ["file--example"] } };
    // Imported extension rows are plain objects, despite the older model class annotation.
    Object.assign(model, { extensions: [row] });
    const payload = serializeFormModel(model);
    expect(payload.extensions).toEqual({ "archive-ext": { contains_refs: ["file--example"] } });
    expect(model.extensions).toEqual([row]);
    expect(payload["stixService"]).toBeUndefined();
    payload.extensions!["archive-ext"]["contains_refs"] = [];
    expect(row["archive-ext"].contains_refs).toEqual(["file--example"]);
  });

  it("preserves extension fields regardless of their position in a row", () => {
    const model = new Artifact({} as StixService);
    model.id = "artifact--example";
    model.type = "artifact";
    Object.assign(model, {
      extensions: [
        {
          "extension-definition--example": { extension_type: "property-extension" },
          false_value: false,
          count: 0,
          x509_v3_extensions: { basic_constraints: "CA:FALSE" },
        },
      ],
    });
    const payload = serializeFormModel(model);
    expect(payload.extensions?.["extension-definition--example"]).toMatchObject({
      false_value: false,
      count: 0,
    });
    expect(payload["x509_v3_extensions"]).toEqual({ basic_constraints: "CA:FALSE" });
  });

  it("rejects incomplete objects before they reach storage", () => {
    const model = new Artifact({} as StixService);
    model.id = undefined;
    expect(() => serializeFormModel(model)).toThrow("requires a type and id");
  });
});
