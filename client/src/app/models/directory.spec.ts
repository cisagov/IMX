import "@angular/compiler";
import { describe, expect, it } from "vitest";
import type { StixService } from "../stix-service.service";
import { Directory, isDirectoryPath } from "./directory";

describe("directory path validation", () => {
  it.each([
    "/",
    "\\",
    "/var/tmp",
    "relative/path/",
    "C:\\Program Files\\Example",
    "\\\\server\\share",
  ])("accepts filesystem path %s", (path) => {
    expect(isDirectoryPath(path)).toBe(true);
  });

  it.each([
    undefined,
    null,
    42,
    {},
    "",
    "plain-name",
    "line\nbreak/path",
    "path/line\rbreak",
    "path/\u2028break",
    "path/\u2029break",
  ])("rejects non-path and multiline values: %s", (path) => {
    expect(isDirectoryPath(path)).toBe(false);
  });

  it("handles long separator runs and keeps valid paths longer than 200 characters", () => {
    expect(isDirectoryPath(`/${"directory/".repeat(10_000)}last`)).toBe(true);
    expect(isDirectoryPath(`${"\\".repeat(50_000)}\n/invalid`)).toBe(false);
    expect(isDirectoryPath("name".repeat(50_000))).toBe(false);
  });

  it("uses the path validator in the directory form and keeps the required-field message", () => {
    const directory = new Directory({} as StixService);
    const validate = directory
      .getQuestions()
      .find((question) => question.key === "path")?.validatorFn;
    expect(validate).toBeDefined();
    expect(validate?.({ path: "" })).toEqual({ valid: false, errorMessage: "Path is required" });
    expect(validate?.({ path: "plain-name" })).toEqual({
      valid: false,
      errorMessage: "Must be a valid path structure",
    });
    expect(validate?.({ path: "C:\\Example" })).toEqual({ valid: true });
  });
});
