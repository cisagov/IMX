import "@angular/compiler";
import { describe, expect, it } from "vitest";
import { HowObservableComponent } from "./how-observable.component";

function field(currentField: string, value: string) {
  return {
    currentField,
    currentPlaceholder: "",
    value,
    type: "text",
    error: "",
    hybrid_options: [],
    field_options: [],
    resultArr: [],
    arr: [],
  };
}

describe("guided observable input validation", () => {
  const component = new HowObservableComponent({} as never, {} as never, {} as never, {} as never);

  it.each(["url", "URL", "value"])("validates HTTP URLs through the %s field", (name) => {
    component.currentObservableType = "URL";
    for (const value of [
      "https://example.test/path?source=report",
      "http://example.test:8080/path",
      "example.test:8080/path",
      "localhost:8080/path",
      "example.test/path",
      "example.test/redirect?next=https://example.test/path",
    ]) {
      expect(component.isValid(field(name, value))).toBe(true);
    }
    for (const value of [
      "javascript:alert(1)",
      "javascript:80/alert(1)",
      "data:80/plain",
      "custom:80/path",
      "custom.scheme://example.test/path",
      "ftp://example.test/file",
      "https://user:password@example.test/",
      "https:///example.test/",
      "https://example..test/",
      "https://example.test/\npath",
      "a".repeat(50_000) + "!",
    ]) {
      const input = field(name, value);
      expect(component.isValid(input)).toBe(false);
      expect(input.error).not.toBe("");
    }
  });

  it("rejects imported non-string URLs without throwing", () => {
    const input = field("url", 42 as unknown as string);
    expect(component.isValid(input)).toBe(false);
  });

  it("validates Windows and POSIX paths without imposing a new length limit", () => {
    for (const value of ["/var/log/", "C:\\Windows\\System32", "/" + "a".repeat(500)]) {
      expect(component.isValid(field("path", value))).toBe(true);
    }
    for (const value of ["a".repeat(50_000), "/".repeat(50_000) + "\ninvalid"]) {
      expect(component.isValid(field("path", value))).toBe(false);
    }
  });

  it.each(["SSDEEP", "hashes"])("recognizes SSDEEP in %s without nested repetition", (name) => {
    for (const value of ["3:AbCdEf/+:GhIjKl+", "96:abcdef:ghijkl", "3::"]) {
      expect(component.isValid(field(name, value))).toBe(true);
    }
    for (const value of ["ddd:www:www", "ddd:" + "w".repeat(50_000) + "!", "3:abc:def!"]) {
      expect(component.isValid(field(name, value))).toBe(false);
    }
  });
});
