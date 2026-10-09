import "@angular/compiler";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { CopyPasteDialogComponent } from "./copy-paste-dialog.component";

// mock services
class NgbActiveModalMock {
  dismiss() {}
  close() {}
}
class IdentifyStixServiceMock {
  postIdentifyStix = vi.fn();
  postIdentifyStixFile = vi.fn();
}
class MispStixServiceMock {
  mispToStix = vi.fn(async (_text: string) => ({
    type: "bundle",
    objects: [{ id: "t1", type: "file", name: "test.txt" }],
  }));
}
class AnnouncementServiceMock {
  show() {}
}
class EnvServiceMock {
  env = { imxServer: { url: "http://localhost", user: "u", pass: "p" } };
}
class StixServiceMock {
  bundle = { objects: [] };
}

describe("CopyPasteDialogComponent", () => {
  let component: CopyPasteDialogComponent;
  let identifyStix: IdentifyStixServiceMock;
  let mispStix: MispStixServiceMock;

  beforeEach(() => {
    identifyStix = new IdentifyStixServiceMock();
    mispStix = new MispStixServiceMock();
    const dependencies = [
      new NgbActiveModalMock(),
      identifyStix,
      new StixServiceMock(),
      new AnnouncementServiceMock(),
      new EnvServiceMock(),
      mispStix,
    ] as unknown as ConstructorParameters<typeof CopyPasteDialogComponent>;
    component = new CopyPasteDialogComponent(...dependencies);
  });

  it("should toggle disableParse when tab set to copy-paste based on textBody", () => {
    component.setTab("copy-paste");
    expect(component.disableParse).toBe(true);
    component.textBody = "data";
    component.setTab("copy-paste");
    expect(component.disableParse).toBe(false);
  });

  it("should update disableParse based on text and misp bodies", () => {
    component.tab = "copy-paste";
    component.textBody = "";
    component.mispBody = "";
    component.textBodyChange();
    expect(component.disableParse).toBe(true);
    component.textBody = "x";
    component.textBodyChange();
    expect(component.disableParse).toBe(false);
  });

  it("onFileChanged should set formData and toggle disableParse", () => {
    component.filePassword = "previous-password";
    const file = new File(["content"], "test.txt", { type: "text/plain" });
    const input = document.createElement("input");
    input.type = "file";
    Object.defineProperty(input, "files", { value: [file] });
    input.addEventListener("change", (event) => component.onFileChanged(event));
    input.dispatchEvent(new Event("change"));
    expect(component.selectedFiles.length).toBe(1);
    expect(component.formData.get("file")).toBeInstanceOf(File);
    expect(component.disableParse).toBe(false);
    expect(component.filePassword).toBe("");
  });

  it("disables parsing when a file selection is cleared", () => {
    component.selectedFiles = [new File(["content"], "test.txt")];
    component.disableParse = false;
    const input = document.createElement("input");
    input.type = "file";
    input.addEventListener("change", (event) => component.onFileChanged(event));
    input.dispatchEvent(new Event("change"));
    expect(component.selectedFiles).toEqual([]);
    expect(component.targetFile).toBeUndefined();
    expect(component.formData.has("file")).toBe(false);
    expect(component.disableParse).toBe(true);
  });

  it("readFileAsText preserves raw JSON content", async () => {
    const file = new File(['{"a":1}'], "data.json", { type: "application/json" });
    const text = await component.readFileAsText(file);
    expect(text).toBe('{"a":1}');
  });

  it("uploads text without changing STIX escapes, Windows paths, or line boundaries", async () => {
    const text = "[file:name = 'report\\'s.exe']\nC:\\new\\report.exe";
    component.tab = "upload-file";
    component.selectedFiles = [new File([text], "report.txt", { type: "text/plain" })];
    identifyStix.postIdentifyStix.mockResolvedValue({ objects: [] });
    await component.onParse();
    expect(identifyStix.postIdentifyStix).toHaveBeenCalledWith(text);
    expect(component.isParsed).toBe(true);
  });

  it.each([true, false])("clears an upload password after parsing succeeds=%s", async (success) => {
    component.tab = "upload-file";
    component.selectedFiles = [new File(["encrypted"], "report.pdf")];
    component.filePassword = "document-password";
    if (success) identifyStix.postIdentifyStixFile.mockResolvedValue({ objects: [] });
    else
      identifyStix.postIdentifyStixFile.mockRejectedValue(
        new Error("The PDF password is incorrect."),
      );
    await component.onParse();
    expect(identifyStix.postIdentifyStixFile).toHaveBeenCalledWith(
      component.formData,
      "report.pdf",
      "document-password",
    );
    expect(component.filePassword).toBe("");
    expect(component.isParsed).toBe(success);
    if (!success) expect(component.imxServerConnectionError).toContain("password is incorrect");
  });

  it("makes patterns and other extracted STIX types visible for review", async () => {
    const pattern = "[ipv4-addr:value = '192.0.2.1']";
    identifyStix.postIdentifyStix.mockResolvedValue({
      objects: [
        { id: "indicator--test", type: "indicator", pattern },
        { id: "attack-pattern--test", type: "attack-pattern", name: "Example technique" },
      ],
    });
    await component.onParse();
    expect(component.objects2DArray).toContainEqual(["indicator", "Indicator"]);
    expect(component.objects2DArray).toContainEqual(["attack-pattern", "Attack Pattern"]);
    expect(component.getComponentDisplay(component.allObjects[0])).toBe(pattern);
  });

  it("onParse copy-paste processes objects and sets flags", async () => {
    identifyStix.postIdentifyStix.mockResolvedValue({
      objects: [{ id: "obj1", type: "file", name: "a.txt" }],
    });
    component.tab = "copy-paste";
    component.textBody = "sample";
    await component.onParse();
    expect(component.isParsed).toBe(true);
    expect(component.allObjects.length).toBe(1);
    expect(component.parsedObjects["file"][0].name).toBe("a.txt");
  });

  it("accepts the unwrapped MISP conversion bundle", async () => {
    component.tab = "misp-stix";
    component.mispBody = '{"response":[{"Event":{"id":"7"}}]}';
    await component.onParse();
    expect(mispStix.mispToStix).toHaveBeenCalledWith('{"Event":{"id":"7"}}');
    expect(component.allObjects).toEqual([{ id: "t1", type: "file", name: "test.txt" }]);
    expect(component.isParsed).toBe(true);
    expect(component.isLoading).toBe(false);
  });

  it("clears loading and stale selections when conversion rejects", async () => {
    mispStix.mispToStix.mockRejectedValue(new Error("Conversion unavailable"));
    component.tab = "misp-stix";
    component.mispBody = "{}";
    component.selectedObjects = ["old-object"];
    component.isParsed = true;
    await component.onParse();
    expect(component.isLoading).toBe(false);
    expect(component.isParsed).toBe(false);
    expect(component.selectedObjects).toEqual([]);
    expect(component.imxServerConnectionError).toContain("Conversion unavailable");
  });

  it("reports an empty import response without dereferencing it", async () => {
    identifyStix.postIdentifyStix.mockResolvedValue(undefined);
    await component.onParse();
    expect(component.isLoading).toBe(false);
    expect(component.isParsed).toBe(false);
    expect(component.imxServerConnectionError).toContain("returned no data");
  });

  it("rejects malformed objects at the import boundary", async () => {
    identifyStix.postIdentifyStix.mockResolvedValue({ objects: [{ name: "missing id/type" }] });
    await component.onParse();
    expect(component.allObjects).toEqual([]);
    expect(component.isLoading).toBe(false);
    expect(component.isParsed).toBe(false);
  });

  it("updateSelectAll toggles selection", () => {
    component.allObjects = [{ id: "1" }, { id: "2" }];
    component.updateSelectAll();
    expect(component.selectedObjects).toEqual(["1", "2"]);
    expect(component.selectAll).toBe(true); // toggled to true after selecting
  });

  it("getComponentDisplay returns correct string for various types", () => {
    const fileComponent = { type: "file", name: "foo.txt" };
    const artifactComp = { type: "artifact", url: "http://example.com" };
    const nsx = { type: "windows-registry-key", key: "HKLM\\Software" };
    expect(component.getComponentDisplay(fileComponent)).toBe("foo.txt");
    expect(component.getComponentDisplay(artifactComp)).toBe("http://example.com");
    expect(component.getComponentDisplay(nsx)).toBe("HKLM\\Software");
  });
});
