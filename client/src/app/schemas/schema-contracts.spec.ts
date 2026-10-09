import { Validator } from "jsonschema";
import { describe, expect, it } from "vitest";
import relationships from "../models/Appendix_B.json";
import hmlStatement from "./common/extension-definitions/predefined/hml-statement.json";
import malwareBehavior from "./common/malware-behavior.json";
import malwareMethod from "./common/malware-method.json";

const identifierSchemaId =
  "https://raw.githubusercontent.com/oasis-open/cti-stix2-json-schemas/stix2.1/schemas/common/identifier.json";

// Exercise the same validator used by the application against the relevant
// property contract, independently of unrelated required STIX object fields.
describe("STIX schema contracts", () => {
  it("enforces confidence bounds on imported STIX 1.x statements", () => {
    const validator = new Validator();
    for (const confidence of [0, 50, 100]) {
      expect(validator.validate({ confidence }, hmlStatement).valid).toBe(true);
    }
    for (const confidence of [-1, 101]) {
      expect(validator.validate({ confidence }, hmlStatement).valid).toBe(false);
    }
  });

  it.each([malwareBehavior, malwareMethod])(
    "validates contributor references for $title using the client field name",
    (schema) => {
      const validator = new Validator();
      validator.addSchema({ type: "string" }, identifierSchemaId);
      const properties = schema.allOf[1]?.properties;
      if (!properties) throw new Error("Missing malware object properties");
      const contributorSchema = {
        type: "object",
        properties: { contributor_refs: properties.contributor_refs },
      };
      expect(
        validator.validate({ contributor_refs: ["identity--author"] }, contributorSchema).valid,
      ).toBe(true);
      for (const contributor_refs of [[], ["malware--wrong-type"], "identity--wrong-shape"]) {
        expect(validator.validate({ contributor_refs }, contributorSchema).valid).toBe(false);
      }
    },
  );

  it("offers the authored-by relationship from malware to intrusion sets", () => {
    expect(relationships.malware["intrusion-set"]).toContain("authored-by");
  });
});
