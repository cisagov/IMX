import "@angular/compiler";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VtDialogComponent } from "./vt-dialog.component";

describe("VtDialogComponent file extraction", () => {
  let component: VtDialogComponent;
  let identifyStix: {
    postIdentifyStix: ReturnType<typeof vi.fn>;
    postIdentifyStixFile: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    identifyStix = { postIdentifyStix: vi.fn(), postIdentifyStixFile: vi.fn() };
    const dependencies = [
      {},
      {},
      {},
      {},
      {},
      {},
      identifyStix,
      {},
    ] as unknown as ConstructorParameters<typeof VtDialogComponent>;
    component = new VtDialogComponent(...dependencies);
  });

  it("reads JSON without adding quotes or escapes", async () => {
    const content = '{"path":"C:\\\\new\\\\report.exe"}';
    const file = new File([content], "report.json");
    await expect(component.readFileAsText(file)).resolves.toBe(content);
  });

  it("preserves original text when requesting indicators from an uploaded file", async () => {
    const content = "[file:name = 'report\\'s.exe']\nC:\\new\\report.exe\n192.0.2.1";
    component.selectedFiles = [new File([content], "report.txt")];
    identifyStix.postIdentifyStix.mockResolvedValue({
      objects: [{ type: "ipv4-addr", value: "192.0.2.1" }],
    });
    await component.onExtractFromFile();
    expect(identifyStix.postIdentifyStix).toHaveBeenCalledWith(content);
    expect(component.textBody).toBe("192.0.2.1");
    expect(component.extractionError).toBe("");
    expect(component.isExtracting).toBe(false);
  });

  it("sends an upload password, surfaces decryption errors, and clears the password", async () => {
    component.selectedFiles = [new File(["encrypted"], "report.pdf")];
    component.filePassword = "wrong-password";
    identifyStix.postIdentifyStixFile.mockResolvedValue({
      status: 400,
      error: { message: "The PDF password is incorrect." },
    });
    await component.onExtractFromFile();
    expect(identifyStix.postIdentifyStixFile).toHaveBeenCalledWith(
      component.formData,
      "report.pdf",
      "wrong-password",
    );
    expect(component.extractionError).toBe("The PDF password is incorrect.");
    expect(component.filePassword).toBe("");
    expect(component.isExtracting).toBe(false);
  });

  it("clears the password when choosing another file", () => {
    component.filePassword = "previous-password";
    const input = document.createElement("input");
    input.type = "file";
    Object.defineProperty(input, "files", { value: [new File(["data"], "report.pdf")] });
    input.addEventListener("change", (event) => component.onFileChanged(event));
    input.dispatchEvent(new Event("change"));
    expect(component.filePassword).toBe("");
  });

  it.each([
    {
      label: "query and fragment",
      input: "Observed https://example.com/search?first=one&second=two#details in traffic.",
      canonical: "https://example.com/search?first=one&second=two#details",
    },
    {
      label: "prose punctuation",
      input: "Observed (https://example.com/payload).",
      canonical: "https://example.com/payload",
    },
    {
      label: "IPv6 authority and brackets in the path",
      input: "Observed https://[2001:db8::1]:8443/a[1]?q=x#fragment in traffic.",
      canonical: "https://[2001:db8::1]:8443/a[1]?q=x#fragment",
    },
    {
      label: "defanged notation",
      input: "Observed hxxps://EXAMPLE[.]COM/payload?a=1#details in traffic.",
      canonical: "https://example.com/payload?a=1#details",
    },
  ])(
    "uses the server URL unchanged for pasted and uploaded $label",
    async ({ input, canonical }) => {
      identifyStix.postIdentifyStix.mockResolvedValue({
        objects: [{ type: "url", id: "url--example", value: canonical }],
      });

      await expect(component["extractIndicatorsFromText"](input)).resolves.toBe(canonical);

      component.selectedFiles = [new File([input], "report.txt")];
      await component.onExtractFromFile();
      expect(component.textBody).toBe(canonical);
      expect(identifyStix.postIdentifyStix).toHaveBeenNthCalledWith(1, input);
      expect(identifyStix.postIdentifyStix).toHaveBeenNthCalledWith(2, input);
      expect(component["validateAndClassifyInputs"](component.textBody).urls).toEqual([canonical]);
    },
  );

  it("retains canonical URLs from document uploads", async () => {
    const canonical = "https://[2001:db8::1]/payload?q=a&v=b#details";
    component.selectedFiles = [new File(["document"], "report.pdf")];
    identifyStix.postIdentifyStixFile.mockResolvedValue({
      objects: [{ type: "url", id: "url--example", value: canonical }],
    });
    await component.onExtractFromFile();
    expect(component.textBody).toBe(canonical);
    expect(component["validateAndClassifyInputs"](component.textBody).urls).toEqual([canonical]);
  });

  it("does not recreate URLs the server rejected", async () => {
    const input = "Observed https://example.com:99999/payload in traffic.";
    identifyStix.postIdentifyStix.mockResolvedValue({ objects: [] });
    await expect(component["extractIndicatorsFromText"](input)).resolves.toBeNull();
    component.selectedFiles = [new File([input], "report.txt")];
    await component.onExtractFromFile();
    expect(component.textBody).toBe("");
    expect(component.extractionError).toBe("No indicators found in the uploaded file.");
  });

  it("deduplicates server values and suppresses only domains represented by URLs", async () => {
    const hash = "a".repeat(64);
    const values = [
      { type: "url", value: "https://example.com/path" },
      { type: "url", value: "https://example.com/path?a=1" },
      { type: "url", value: "https://example.com/path?a=1" },
      { type: "domain-name", value: "example.com" },
      { type: "domain-name", value: "independent.example" },
      { type: "ipv4-addr", value: "192.0.2.1" },
      { type: "ipv4-addr", value: "192.0.2.1" },
      { type: "file", hashes: { "SHA-256": hash, MD5: "b".repeat(32) } },
    ];
    identifyStix.postIdentifyStix.mockResolvedValue({
      objects: values.map((object, index) => ({ ...object, id: object.type + "--" + index })),
    });
    await expect(component["extractIndicatorsFromText"]("report")).resolves.toBe(
      [
        "https://example.com/path",
        "https://example.com/path?a=1",
        "192.0.2.1",
        "independent.example",
        hash,
      ].join("\n"),
    );
  });

  it.each(["hxxps://example[.]com/path", "https://example[.]com/path", "192[.]0[.]2[.]1"])(
    "leaves defanged input %s for server extraction",
    (input) => {
      const classification = component["validateAndClassifyInputs"](input);
      expect(classification.invalid).toEqual([input]);
      expect(classification.urls).toEqual([]);
    },
  );
});
