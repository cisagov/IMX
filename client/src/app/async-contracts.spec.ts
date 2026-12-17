import "@angular/compiler";
import { HttpHeaders } from "@angular/common/http";
import { Observable, Subject, of, throwError } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db.service";
import { BundleComponent } from "./bundle/bundle.component";
import { Bundle } from "./models/bundle";
import { StixService } from "./stix-service.service";
import { StixObject } from "./types/stix";

const database = {
  records: { first: vi.fn(), toArray: vi.fn() },
  query: { equals: vi.fn(), startsWithIgnoreCase: vi.fn() },
  cache: { where: vi.fn(), put: vi.fn(), bulkPut: vi.fn(), toArray: vi.fn() },
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

function service() {
  const instance = Object.create(StixService.prototype) as StixService;
  const request = vi.fn(
    (_method: string, _url: string, _options?: unknown, _body?: unknown): Observable<unknown> =>
      of({}),
  );
  const sendData = vi.fn();
  const certificate = vi.fn(async (headers: HttpHeaders) => headers);
  Object.assign(instance, {
    apiRoots: [],
    apiRoots2: [],
    taxiiServerType: "a1",
    permissionType: "can_write",
    taxiiServer: { url: "https://taxii.example/", username: "reader", password: "secret" },
    envService: {
      imxServerUrl: "https://imx.example",
      getConfigObj: (_field: string, key: string) => (key === "apiVersion" ? "v1" : undefined),
    },
    taxiiService: { selectedTaxiiServer: "" },
    pullHeaders: new HttpHeaders(),
    httpHeaders: new HttpHeaders(),
    taxiiHttpReq: request,
    getCertHeader: certificate,
    sendData,
    rootRequestsCount: 0,
    rootResponsesCount: 0,
    selectedAPIRoot: "root",
    origID: "",
    imxCacheIndex: 5,
    addIdentity: vi.fn(),
    updateMarkingDef: vi.fn(async () => ({})),
  });
  return { instance, request, certificate, sendData };
}

beforeEach(() => {
  vi.clearAllMocks();
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => {
      saved.set(key, value);
    },
    removeItem: (key: string) => {
      saved.delete(key);
    },
    clear: () => saved.clear(),
    key: (index: number) => Array.from(saved.keys())[index] ?? null,
    get length() {
      return saved.size;
    },
  } satisfies Storage);
  // Spy on the shared instance: Angular bundles source modules before Vitest runs.
  database.cache.where.mockReturnValue(database.query);
  database.query.equals.mockReturnValue(database.records);
  database.query.startsWithIgnoreCase.mockReturnValue(database.records);
  vi.spyOn(db.imxCache, "where").mockImplementation(database.cache.where);
  vi.spyOn(db.imxCache, "toArray").mockImplementation(database.cache.toArray);
  vi.spyOn(db.imxCache, "put").mockImplementation(database.cache.put);
  vi.spyOn(db.imxCache, "bulkPut").mockImplementation(database.cache.bulkPut);
  database.records.first.mockResolvedValue(undefined);
  database.records.toArray.mockResolvedValue([]);
  database.cache.toArray.mockResolvedValue([]);
  database.cache.put.mockResolvedValue(undefined);
  database.cache.bulkPut.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "debug").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TAXII request completion", () => {
  it("rejects discovery when a child request fails and clears loading", async () => {
    const { instance, request } = service();
    const error = new Error("Child root unavailable");
    request
      .mockReturnValueOnce(of({ api_roots: ["https://taxii.example/root/"] }))
      .mockReturnValueOnce(throwError(() => error));
    await expect(instance.refreshTaxiiUrls()).rejects.toBe(error);
    expect(instance.isLoading).toBe(false);
    expect(instance.apiRoots).toEqual([]);
  });

  it("rejects certificate failures while loading child routes", async () => {
    const { instance, certificate, request } = service();
    const error = new Error("Certificate unavailable");
    certificate.mockRejectedValueOnce(error);
    await expect(instance.getChildren(["https://taxii.example/root/"])).rejects.toBe(error);
    expect(instance.isLoading).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it("keeps discovery pending until collections arrive and exposes writable roots", async () => {
    const { instance, request } = service();
    const response = new Subject<unknown>();
    request
      .mockReturnValueOnce(of({ api_roots: ["https://taxii.example/root/"] }))
      .mockReturnValueOnce(of({ title: "Writable root" }))
      .mockReturnValueOnce(response);
    const completed = vi.fn();
    const pending = instance.refreshTaxiiUrls().then(completed);
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
    expect(completed).not.toHaveBeenCalled();
    response.next({ collections: [{ id: "collection", can_write: true }] });
    response.complete();
    await pending;
    expect(instance.apiRoots).toEqual([
      {
        apiPath: "Writable root",
        title: "Writable root",
        childRoot: "https://taxii.example/root/",
        collections: [{ id: "collection", can_write: true }],
      },
    ]);
    expect(instance.isLoading).toBe(false);
  });

  it("rejects malformed discovery and collection payloads", async () => {
    const { instance, request } = service();
    request.mockReturnValueOnce(of({ api_roots: [17] }));
    await expect(instance.refreshTaxiiUrls()).rejects.toThrow("invalid API roots");
    request
      .mockReturnValueOnce(of({ title: "Root" }))
      .mockReturnValueOnce(of({ collections: [{ id: "collection", can_write: "true" }] }));
    await expect(instance.getChildren(["https://taxii.example/root/"])).rejects.toThrow(
      "invalid collections",
    );
    expect(instance.apiRoots).toEqual([]);
  });

  it("settles config loading after a collection request fails", async () => {
    const { instance, request, sendData } = service();
    request.mockReturnValueOnce(throwError(() => ({ status: 403, description: "Access denied" })));
    const load = Reflect.get(instance, "getCollectionsIds") as (url: string) => Promise<boolean>;
    await expect(load.call(instance, "https://taxii.example/taxii2/")).resolves.toBe(true);
    expect(instance.showConnectionError).toBe(true);
    expect(instance.apiRootProcessingError).toBe("Access denied");
    expect(instance.rootResponsesCount).toBe(instance.rootRequestsCount);
    expect(sendData).toHaveBeenCalledWith({ type: "config-loading", value: false });
  });
});

describe("STIX cache completion", () => {
  const object = { id: "indicator--example", type: "indicator", name: "Example" };

  it("awaits the cache write and marking refresh while preserving existing order", async () => {
    const { instance } = service();
    const write = deferred<void>();
    const marking = deferred<Record<string, string>>();
    database.records.first.mockResolvedValue({ index: 2 });
    database.cache.put.mockReturnValueOnce(write.promise);
    const updateMarkingDef = vi
      .spyOn(instance, "updateMarkingDef")
      .mockReturnValueOnce(marking.promise);
    const updateReport = vi.spyOn(instance, "updateReportObjRef").mockResolvedValue(true);
    const completed = vi.fn();
    const pending = instance.addComponent(object).then(completed);
    await vi.waitFor(() => expect(database.cache.put).toHaveBeenCalled());
    expect(updateReport).not.toHaveBeenCalled();
    write.resolve();
    await vi.waitFor(() => expect(updateMarkingDef).toHaveBeenCalled());
    expect(completed).not.toHaveBeenCalled();
    marking.resolve({});
    await pending;
    expect(database.cache.put).toHaveBeenCalledWith({ id: object.id, index: 2, object });
    expect(instance.imxCacheIndex).toBe(5);
    expect(completed).toHaveBeenCalledWith(true);
  });

  it("propagates cache failures instead of resolving a successful add", async () => {
    const { instance } = service();
    const error = new Error("Storage unavailable");
    database.cache.put.mockRejectedValueOnce(error);
    await expect(instance.addComponent(object)).rejects.toBe(error);
    expect(instance.updateMarkingDef).toHaveBeenCalled();
  });

  it("propagates ACS read/write failures and preserves unrelated markings", async () => {
    const { instance } = service();
    const error = new Error("ACS storage unavailable");
    database.cache.toArray.mockRejectedValueOnce(error);
    await expect(instance.updateAcsMark("marking-definition--removed")).rejects.toBe(error);
    const objects = [
      {
        id: object.id,
        index: 1,
        object: {
          ...object,
          object_marking_refs: ["marking-definition--removed", "marking-definition--retained"],
        },
      },
      {
        id: "indicator--other",
        index: 2,
        object: {
          id: "indicator--other",
          type: "indicator",
          object_marking_refs: ["marking-definition--removed"],
        },
      },
    ];
    database.cache.toArray.mockResolvedValueOnce(objects);
    localStorage.setItem("new_version_objects", JSON.stringify([object.id]));
    const write = deferred<void>();
    database.cache.bulkPut.mockReturnValueOnce(write.promise);
    const completed = vi.fn();
    const pending = instance.updateAcsMark("marking-definition--removed").then(completed);
    await vi.waitFor(() => expect(database.cache.bulkPut).toHaveBeenCalled());
    expect(completed).not.toHaveBeenCalled();
    expect(objects[0]?.object.object_marking_refs).toEqual(["marking-definition--retained"]);
    expect(objects[1]?.object).not.toHaveProperty("object_marking_refs");
    expect(objects[0]?.object).toHaveProperty("modified");
    expect(objects[1]?.object).not.toHaveProperty("modified");
    write.reject(error);
    await expect(pending).rejects.toBe(error);
  });

  it("awaits report persistence and propagates query and write failures", async () => {
    const { instance } = service();
    const error = new Error("Report storage unavailable");
    database.records.toArray.mockRejectedValueOnce(error);
    await expect(instance.updateReportObjRef()).rejects.toBe(error);
    const report = {
      id: "report--example",
      index: 1,
      object: { id: "report--example", type: "report", object_refs: [object.id] },
    };
    database.records.toArray.mockResolvedValueOnce([report]);
    const write = deferred<void>();
    database.cache.bulkPut.mockReturnValueOnce(write.promise);
    const completed = vi.fn();
    const pending = instance.updateReportObjRef().then(completed);
    await vi.waitFor(() => expect(database.cache.bulkPut).toHaveBeenCalledWith([report]));
    expect(completed).not.toHaveBeenCalled();
    write.reject(error);
    await expect(pending).rejects.toBe(error);
  });

  it("resolves the marking refresh with local markings when no TAXII server is configured", async () => {
    const { instance } = service();
    const getMarkingDefinition = vi.fn();
    database.cache.toArray.mockResolvedValueOnce([
      {
        id: "marking-definition--local",
        index: 1,
        object: { id: "marking-definition--local", type: "marking-definition", name: "Local" },
      },
    ]);
    Object.assign(instance, {
      updateMarkingDef: StixService.prototype.updateMarkingDef,
      getMarkingDefinition,
      bundle: { objects: [] },
      envService: {
        wait: () => new Promise(() => {}),
        waitInit: async () => true,
        getConfig: () => undefined,
      },
    });
    await expect(instance.updateMarkingDef()).resolves.toEqual({
      "marking-definition--local": "Local",
    });
    expect(getMarkingDefinition).not.toHaveBeenCalled();
  });

  it("keeps stored ACS names on reload before the in-memory bundle has loaded", async () => {
    const { instance } = service();
    const acs = {
      id: "marking-definition--acs",
      type: "marking-definition",
      extensions: {
        "extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce": {
          policy_reference: "urn:isa:policy:acs:ns:v3.0?privdefault=deny&sharedefault=deny",
          control_set: { classification: "U" },
        },
      },
    };
    database.cache.toArray.mockResolvedValueOnce([{ id: acs.id, index: 1, object: acs }]);
    Object.assign(instance, {
      updateMarkingDef: StixService.prototype.updateMarkingDef,
      getMarkingDefinition: vi.fn(),
      bundle: { objects: [] },
      envService: { waitInit: async () => true, getConfig: () => undefined },
    });
    await instance.updateMarkingDef();
    expect(JSON.parse(localStorage.getItem("acs-type") ?? "{}")).toEqual({
      "marking-definition--acs": "Federal",
    });
  });

  it("skips the remote search when /config only lists TAXII servers by name", async () => {
    const { instance } = service();
    const getMarkingDefinition = vi.fn();
    Object.assign(instance, {
      updateMarkingDef: StixService.prototype.updateMarkingDef,
      getMarkingDefinition,
      bundle: { objects: [] },
      envService: {
        waitInit: async () => true,
        getConfig: (field: string) => (field === "taxii_servers" ? ["default", "ais"] : undefined),
      },
    });
    await expect(instance.updateMarkingDef()).resolves.toEqual({});
    expect(getMarkingDefinition).not.toHaveBeenCalled();
  });

  it("fetches remote markings for the connected TAXII server", async () => {
    const { instance } = service();
    const getMarkingDefinition = vi.fn(() => Promise.reject(new Error("offline")));
    Object.assign(instance, {
      updateMarkingDef: StixService.prototype.updateMarkingDef,
      getMarkingDefinition,
      taxiiService: { selectedTaxiiServer: "default" },
      bundle: { objects: [] },
      envService: {
        waitInit: async () => true,
        getConfig: (field: string) => (field === "taxii_servers" ? ["default"] : undefined),
      },
    });
    await expect(instance.updateMarkingDef()).resolves.toEqual({});
    expect(getMarkingDefinition).toHaveBeenCalled();
  });
});

describe("CUI publication completion", () => {
  const marking: StixObject = {
    id: "marking-definition--example",
    type: "marking-definition",
    extensions: { "extension-definition--dff17fb3-edcb-4f99-ad1b-4b751c95738a": {} },
  };

  it("publishes only CUI markings and waits for submission status persistence", async () => {
    const { instance, request } = service();
    const status = deferred<void>();
    const saveStatus = vi.fn(() => status.promise);
    Object.assign(instance, {
      getCuiRootAndCollections: vi.fn(async () => ({ api: "root", collection: { id: "cui" } })),
      getBaseURLs: vi.fn(() => ({ baseTaxiiURL: "https://taxii.example/" })),
      saveStatus,
      loggingService: { logEvent: vi.fn(async () => {}) },
    });
    request.mockReturnValueOnce(of({ id: "submission", status: "complete" }));
    const bundle = new Bundle([marking, { id: "indicator--example", type: "indicator" }]);
    const completed = vi.fn();
    const pending = instance.publishCui(bundle).then(completed);
    await vi.waitFor(() => expect(saveStatus).toHaveBeenCalled());
    expect(completed).not.toHaveBeenCalled();
    const serialized: unknown = request.mock.calls[0]?.[3];
    expect(typeof serialized).toBe("string");
    if (typeof serialized !== "string") throw new Error("Expected serialized TAXII bundle");
    expect(JSON.parse(serialized).objects).toEqual([marking]);
    status.resolve();
    await pending;
    expect(completed).toHaveBeenCalledWith(true);
  });

  it("returns failure when publication fails", async () => {
    const { instance, request } = service();
    Object.assign(instance, {
      getCuiRootAndCollections: vi.fn(async () => ({ api: "root", collection: { id: "cui" } })),
      getBaseURLs: vi.fn(() => ({ baseTaxiiURL: "https://taxii.example/" })),
      saveStatus: vi.fn(),
      loggingService: { logEvent: vi.fn(async () => {}) },
    });
    request.mockReturnValueOnce(throwError(() => new Error("Publication failed")));
    await expect(instance.publishCui(new Bundle([marking]))).resolves.toBe(false);
    expect(instance.saveStatus).not.toHaveBeenCalled();
  });
});

describe("bundle removal completion", () => {
  function component() {
    const instance = Object.create(BundleComponent.prototype) as BundleComponent;
    const remove = vi.fn(async (_id: string) => {});
    Object.assign(instance, {
      envService: { getConfigObj: () => "identity--default" },
      stixService: {
        removedCustomObj: [],
        removeComponent: remove,
        promptDelete: [],
        bundle: { objects: [] },
      },
      deletedCISAIdentity: false,
      guidedUI: false,
      updateGroupByTLP: vi.fn(),
      clearSearchResults: vi.fn(),
    });
    return { instance, remove };
  }

  it("awaits child removals before refreshing the bundle", async () => {
    const { instance, remove } = component();
    const child = deferred<void>();
    remove
      .mockImplementationOnce(async () => {
        instance.stixService.removedCustomObj.push({ id: "custom--child" });
      })
      .mockReturnValueOnce(child.promise);
    const completed = vi.fn();
    const pending = instance.removeObject("extension-definition--example").then(completed);
    await vi.waitFor(() => expect(remove).toHaveBeenCalledWith("custom--child"));
    expect(instance.updateGroupByTLP).not.toHaveBeenCalled();
    expect(completed).not.toHaveBeenCalled();
    child.resolve();
    await pending;
    expect(instance.updateGroupByTLP).toHaveBeenCalled();
    expect(instance.stixService.removedCustomObj).toEqual([]);
    expect(completed).toHaveBeenCalledWith(true);
  });

  it("reports failure without marking the default identity deleted", async () => {
    const { instance, remove } = component();
    remove.mockRejectedValueOnce(new Error("Deletion failed"));
    await expect(instance.removeObject("identity--default")).resolves.toBe(false);
    expect(instance.deletedCISAIdentity).toBe(false);
    expect(instance.updateGroupByTLP).not.toHaveBeenCalled();
  });

  it("retains failed objects in the multiple-selection list", async () => {
    const { instance } = component();
    instance.selectedObjects = ["indicator--saved", "indicator--failed"];
    vi.spyOn(instance, "removeObject").mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await instance.removeObjects();
    expect(instance.selectedObjects).toEqual(["indicator--failed"]);
  });
});
