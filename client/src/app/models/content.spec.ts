import { describe, expect, it } from "vitest";
import { Content } from "./content";

describe("language content serialization", () => {
  it("preserves escaped strings, arrays and dictionaries as JSON values", () => {
    const fields = {
      "[en] description": 'A "quoted" path: C:\\temp\nnext line',
      "[fr] aliases": ["un", "deux"],
      "[en] labels": { source: 'a"b', count: 0, enabled: false },
    };
    const content = new Content("", "", fields);
    expect(JSON.parse(`{${content.toString()}}`)).toEqual({
      en: { description: fields["[en] description"], labels: fields["[en] labels"] },
      fr: { aliases: ["un", "deux"] },
    });
  });

  it("ignores incomplete field selections without throwing", () => {
    const content = new Content("", "", { missing: "value", "[en] ": "value" });
    expect(content.toString()).toBe("");
  });
});
