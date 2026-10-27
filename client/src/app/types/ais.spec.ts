import { describe, expect, it } from "vitest";
import { aisPublishRoots, AisRootConfig } from "./ais";

const catalog: AisRootConfig[] = [
  {
    apiPath: "ingest",
    title: "Example ingest",
    collections: [
      { id: "example-ingest", title: "Example inbox", can_read: true, can_write: true },
    ],
  },
  {
    apiPath: "federal",
    title: "Example read-only root",
    collections: [{ id: "example-readonly", can_read: true, can_write: false }],
  },
];

describe("AIS deployment endpoints", () => {
  it.each([
    "https://taxii.example.test:8443/proxy/taxii/v2.1-os",
    "https://taxii.example.test:8443/proxy/taxii/v2.1-os/",
  ])("preserves the configured origin, prefix and TAXII version for %s", (base) => {
    const roots = aisPublishRoots(base, catalog);
    expect(roots.map((root) => root.childRoot)).toEqual([
      "https://taxii.example.test:8443/proxy/taxii/v2.1-os/ingest/",
      "https://taxii.example.test:8443/proxy/taxii/v2.1-os/federal/",
    ]);
    expect(roots[0]?.collections[0]?.can_write).toBe(true);
    expect(roots[1]?.collections.every((collection) => !collection.can_write)).toBe(true);
  });

  it("supports a local deployment without a path prefix", () => {
    expect(aisPublishRoots("http://localhost:8080", catalog)[0]?.childRoot).toBe(
      "http://localhost:8080/ingest/",
    );
  });

  it("normalizes repeated trailing slashes while preserving internal path separators", () => {
    const roots = aisPublishRoots("https://taxii.example.test/proxy//taxii///", catalog);
    expect(roots[0]?.childRoot).toBe("https://taxii.example.test/proxy//taxii/ingest/");
  });

  it("preserves a long internal slash run and trims a long trailing run", () => {
    const prefix = `/proxy${"/".repeat(50_000)}taxii`;
    const roots = aisPublishRoots(
      `https://taxii.example.test${prefix}${"/".repeat(50_000)}`,
      catalog,
    );
    expect(roots[0]?.childRoot).toBe(`https://taxii.example.test${prefix}/ingest/`);
  });

  it.each([undefined, null, [], {}, [null], [{ apiPath: "ingest", title: "Missing collections" }]])(
    "does not provide a built-in catalog for absent or malformed roots %s",
    (roots) => {
      expect(aisPublishRoots("https://taxii.example.test/", roots)).toEqual([]);
    },
  );

  it.each([
    ".",
    "..",
    "../escape",
    "/absolute",
    "ingest?query",
    "ingest#fragment",
    "ingest\\escape",
  ])("rejects root paths that could redirect requests: %s", (apiPath) => {
    expect(
      aisPublishRoots("https://taxii.example.test/prefix/", [{ ...catalog[0], apiPath }]),
    ).toEqual([]);
  });

  it("requires valid collection permissions and unique root paths", () => {
    expect(aisPublishRoots("https://taxii.example.test/", [catalog[0], catalog[0]])).toEqual([]);
    expect(
      aisPublishRoots("https://taxii.example.test/", [
        { ...catalog[0], collections: [{ id: "example", can_write: "yes" }] },
      ]),
    ).toEqual([]);
    expect(
      aisPublishRoots("https://taxii.example.test/", [
        { ...catalog[0], collections: [{ id: "" }] },
      ]),
    ).toEqual([]);
  });

  it("derives child URLs instead of trusting an injected catalog endpoint", () => {
    const roots = aisPublishRoots("https://taxii.example.test/prefix/", [
      { ...catalog[0], childRoot: "https://other.example.test/" },
    ]);
    expect(roots[0]?.childRoot).toBe("https://taxii.example.test/prefix/ingest/");
  });

  it.each([
    undefined,
    null,
    "",
    "   ",
    "not a URL",
    "/relative/",
    "file:///tmp/",
    "https://" + "reader:password@taxii.example.test/",
    "https://taxii.example.test/?token=example",
    "https://taxii.example.test/#fragment",
  ])("does not invent a remote fallback for invalid configuration %s", (base) => {
    expect(aisPublishRoots(base, catalog)).toEqual([]);
  });
});
