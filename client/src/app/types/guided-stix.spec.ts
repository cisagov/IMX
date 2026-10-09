import { describe, expect, it } from "vitest";
import { observableFromIndicator } from "./guided-stix";

const base = { type: "indicator", id: "indicator--123", spec_version: "2.1", tlp: "green" };
describe("guided indicator conversion", () => {
  it("preserves equals signs and escaped quotes inside values", () => {
    expect(
      observableFromIndicator({
        ...base,
        pattern: "[url:value = 'https://example.test/?x=1&y=2']",
      }),
    ).toMatchObject({
      type: "url",
      id: "url--123",
      value: "https://example.test/?x=1&y=2",
      tlp: "green",
    });
    expect(
      observableFromIndicator({ ...base, pattern: "[mutex:name = 'user\\'s lock']" })?.["name"],
    ).toBe("user's lock");
  });
  it("collects each complete file hash clause", () => {
    expect(
      observableFromIndicator({
        ...base,
        pattern: "[file:hashes.MD5 = 'abc' OR file:hashes.'SHA-256' = 'def']",
      }),
    ).toMatchObject({ type: "file", id: "file--123", hashes: { MD5: "abc", "SHA-256": "def" } });
  });
  it("rejects unsupported compound patterns without inventing an observable", () => {
    expect(
      observableFromIndicator({ ...base, pattern: "[url:value = 'x' AND url:value = 'y']" }),
    ).toBeUndefined();
    expect(
      observableFromIndicator({ ...base, pattern: "[file:hashes.MD5 = 'abc' OR]" }),
    ).toBeUndefined();
    expect(observableFromIndicator({ ...base, pattern: "[file:size > 2]" })).toBeUndefined();
  });
});
