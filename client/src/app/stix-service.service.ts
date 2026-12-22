import { HttpClient, HttpHeaders } from "@angular/common/http";
import { Injectable, OnInit } from "@angular/core";
import canonicalize from "canonicalize";
import { liveQuery } from "dexie";
import moment from "moment-timezone";
import { lastValueFrom, Observable, Subject } from "rxjs";
import { IdContributingProperties } from "@app/models/id-contributing-properties";
import { SCO_LIST } from "@app/models/sco_list";
import { TLP20_OPTIONS, TLP_OPTIONS } from "@app/tlpMarkingDef";
import { v4 as uuidV4, v5 as uuidV5 } from "uuid";
import { db } from "./db.service";
import { Destination } from "./dialogs/analyst1-dialog/acs-types";
import { EnvService } from "./env-service/env.service";
import { LoggingService } from "./logging-service/logging.service";
import { Bundle } from "./models/bundle";
import { Content } from "./models/content";
import { ExternalReference } from "./models/external-reference";
import { GranularMarking } from "./models/granular-marking";
import { LANGUAGES } from "./models/languages";
import { STIX_OBJECTS_LIST } from "./models/stix-objects";
import { validateStix } from "./shared/utils/validation.utils";
import { TaxiiQueryService } from "./taxii-search/taxii-query.service";
import { TaxiiService } from "./taxii-service/taxii.service";
import type { QueryStixResponse } from "./taxii-search/types";
import { toApiError } from "./types/api";
import { isJsonObject, JsonObject } from "./types/domain";
import { AcsExtension, readAcsExtension, StixObject, TlpOption } from "./types/stix";

@Injectable({
  providedIn: "root",
})
export class StixService implements OnInit {
  objectFromClient: unknown = null;
  bundle: Bundle;
  customObjects: any[];
  alerts: any[] = [];
  externalReferences: ExternalReference[] = [];
  granularMarkings: GranularMarking[] = [];
  extensions: any = [];
  currentIncidentCoreExtension: any = {};
  currentMalwareCorpus: any = {};
  contents: Content[] = [];
  objectMarkingReferences: string[] = [];
  objectMarkingReferencesTemp: string[] = [];
  stringArrayQuestions: string[] = [];
  stringArrays = new Map<string, string[]>();
  results: any;
  granularMarkingSelectors: any[] = [];
  editedGranularMarking: any = undefined;
  editedExternalReference: any = undefined;
  editedExtension: any = undefined;
  editedIncidentCore: any = undefined;
  editedMalwareCorpus: any = undefined;
  revoked: boolean = false;
  lang_options = LANGUAGES;
  currentType = "";
  currentID = "";
  parentExtensionID = ""; // currentID was occasionally getting roguely updated to the ID of a created Custom Object
  newObject = false;
  kill_chainTrack: boolean = false;
  idContributingProperties: Record<string, string[] | undefined>[];
  modalObjectArray: any[] = [];
  customObjReadOnly = false;
  customObjInfo: {
    new?: boolean;
    editing?: boolean;
    type?: string;
    types?: string[];
    parent?: string;
  } = {}; //{"new": true, "parent":"parent","types": ["new-sdo","new-sco"]}; //[["one","new-sdo"],["two","new-sco"]]};
  customTypesToAdd: any[][] = [];
  customTypes: any = {};
  modifyingCustomObj = false;
  removedCustomObj: any[] = [];
  isEditing = false; // Derek - I forget what newObject was for, but it does not seem to work the same way
  deletionQueue: any[] = [];
  added = false;
  toplevelProperties: string[] = [];
  toplevel: any[][] = [];
  public subject = new Subject<any>();
  languageContentsArrays: any[] = [];
  guidedUI: boolean = false;
  acsSelection = "";
  acsObject: StixObject | null = null;
  tempStatusCallback: any;
  duplicates: any[] = []; // Array of duplicated objects for current object being edited in dynamic form

  latencyInit = false;

  hasObjectsToLoad: boolean = false;
  objectsToLoad: any[] = [];
  uploadError = "";
  promptDelete: any[] = [];
  nextDel: any;
  origID: string = "";
  newID: string = "";

  timeZoneOptions: any[] = [];
  formattedTimeZoneOptions: any = {};
  moment = moment;
  timezones: any = {};

  // communicate incident core extension status during incident object creation/editing
  public iceStatus = new Subject<boolean>();
  public mbeStatus = new Subject<boolean>();
  unreadAlerts: number = 0;
  loadingAlerts: boolean = true;
  selectedAlert: any = {};

  //Server Config
  latency: any = {};

  taxiiServer: { url: string; username: string; password: string; required: string[] } = {
    url: "",
    username: "",
    password: "",
    required: [],
  };
  prod = this.envService.getConfig("production");

  revocation = false;
  isLoading: boolean = false;
  relationshipArrOptions: string[] = [];

  sandbox = null;
  defaultRootsForLabels: any[] = [];
  tlpOptions: TlpOption[] | null = null;

  reportName: string = "";
  importReportName: string = "";

  db = db;
  reportNo = 0;
  bundleObservable = liveQuery(() => db.imxCache.orderBy("index").toArray());
  imxCacheIndex = 1;

  uploadErrors = "";
  imxServerConnectionError = "";

  certFound: boolean | undefined;
  cert = "";

  notes: Map<string, any> = new Map();
  new_notes: Map<string, any> = new Map();

  newVersionObjects: string[] = [];

  objectsObservable: Observable<{ founds: { object: StixObject; roots?: string[] }[] }> | null =
    null;

  killChainExternalReferences: ExternalReference[] = [];
  killChainType = "lockheed-martin-cyber-kill-chain";

  expandedObjectTypes: string[] | null = null;
  expandAll = false;
  isGroupByTLP: boolean | null = null;
  expandedTlpTypes: string[] | null = null;

  markingDefinition: Record<string, string> = {};

  //Distinguish Marking Definitions coming from the TAXII server. Not ideal but quick way to solve
  remoteMarkingDefinitions: Set<string> = new Set();
  acsMarkings: Record<string, string> = {};

  encoded: boolean = false;

  private httpHeaders = new HttpHeaders()
    .set("Accept", "application/taxii+json;version=2.1")
    .set("Content-Type", "application/taxii+json;version=2.1")
    .set(
      "Authorization",
      `Basic ${btoa(this.taxiiServer.username + ":" + this.taxiiServer.password)}`,
    );

  private readonly httpHeadersJSON = new HttpHeaders()
    .set("Accept", "*/*")
    .set("Content-Type", `application/json`)
    .set(
      "Authorization",
      `Basic ${btoa(this.taxiiServer.username + ":" + this.taxiiServer.password)}`,
    );

  constructor(
    private readonly httpClient: HttpClient,
    private readonly loggingService: LoggingService,
    private readonly envService: EnvService,
    private readonly taxiiQueryService: TaxiiQueryService,
    private readonly taxiiService: TaxiiService,
  ) {
    this.bundleObservable.subscribe((bundleObjects) => {
      const newBundle = bundleObjects.map((obj) => obj.object);
      this.bundle.objects = newBundle.filter((obj) => STIX_OBJECTS_LIST.includes(obj.type));
      this.customObjects = newBundle.filter((obj) => !STIX_OBJECTS_LIST.includes(obj.type));

      this.imxCacheIndex =
        bundleObjects.length > 0 ? bundleObjects[bundleObjects.length - 1].index + 1 : 1;
    });

    this.bundle = new Bundle([]);
    this.timeZoneOptions = this.moment.tz.names();
    for (let tz of this.timeZoneOptions) {
      this.formattedTimeZoneOptions[tz] = this.showTimezoneAndOffset(tz);
    }

    this.reportName = localStorage.getItem("report-name") ?? "";

    this.bundle.id = `bundle--${uuidV4()}`;
    this.customObjects = [];

    this.idContributingProperties = IdContributingProperties;

    if (localStorage.getItem("imx-cache")) {
      try {
        this.bundle = JSON.parse(localStorage.getItem("imx-cache")!) || new Bundle([]);
      } catch (cause) {
        const e = toApiError(cause);
        console.error("Error parsing saved cached bundle with message: ", e);
        localStorage.removeItem("imx-cache");
      }
    }

    if (localStorage.getItem("custom-types")) {
      try {
        this.customTypes = JSON.parse(localStorage.getItem("custom-types")!) || {};
      } catch (cause) {
        const e = toApiError(cause);
        console.error("Error parsing saved custom object types with message: ", e);
        localStorage.removeItem("custom-types");
      }
    }

    setTimeout(() => {
      if (localStorage.getItem("objects-to-load")) {
        try {
          this.objectsToLoad = JSON.parse(localStorage.getItem("objects-to-load")!) || [];
          this.hasObjectsToLoad = true;
        } catch (cause) {
          const e = toApiError(cause);
          console.error("Error parsing objects to load with message: ", e);
        } finally {
          localStorage.removeItem("objects-to-load");
        }
      }
    }, 1000);

    this.setupCache();
  }

  //May need to move the functions here to somewhere else for SonarQube findings. Best place may be the app.component ngOnInit
  setupCache() {
    this.db.imxCache
      .orderBy("index")
      .last()
      .then((last) => {
        if (last === undefined) this.imxCacheIndex = 1;
        else this.imxCacheIndex = last.index + 1;
      })
      .then(() => {
        this.updateMarkingDef();
      });
  }

  async ngOnInit() {
    const enabledTlpVersions = this.envService.getConfigObj("tlp_config", "enabledTlpVersions");
    if (enabledTlpVersions.length === 1) {
      const tlpVersion = enabledTlpVersions[0].value;
      this.tlpOptions = this.getTlpOptions(tlpVersion);
    }
  }

  /**
   * Remaps marking definition id and names
   * @returns Promise with updated marking definition references
   */
  async updateMarkingDef(): Promise<Record<string, string>> {
    const objects = (await db.imxCache.toArray()).map((record) => record.object);

    return new Promise((res, _rej) => {
      this.markingDefinition = {};
      this.acsMarkings = {};

      objects.forEach((elem) => {
        if (elem.type === "marking-definition") {
          if (elem.extensions?.["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"]) {
            if (elem.name) this.acsMarkings[elem.id] = elem.name;
            else this.identifyAcs(elem);
          } else if (
            elem.extensions?.["extension-definition--dff17fb3-edcb-4f99-ad1b-4b751c95738a"]
          ) {
            this.markingDefinition[elem.id] = this.getCuiDisplay(
              elem.extensions["extension-definition--dff17fb3-edcb-4f99-ad1b-4b751c95738a"],
              elem.id,
            );
          } else this.markingDefinition[elem.id] = elem.name ? elem.name : elem.id;
        }
      });

      //Fetch marking objects from TAXII
      this.envService
        .waitInit()
        .then((_resolve) => {
          const selectedServer = this.taxiiService.selectedTaxiiServer;
          if (!selectedServer) {
            localStorage.setItem("acs-type", JSON.stringify(this.acsMarkings));
            localStorage.setItem("objectMarkingRefs", JSON.stringify(this.markingDefinition));
            return res(this.markingDefinition);
          }

          const markingDefinitionRequest = this.getMarkingDefinition();
          markingDefinitionRequest
            .then((data: QueryStixResponse) => {
              const founds = data?.founds ?? [];
              if (founds.length > 0) {
                founds.forEach((marking: { object: StixObject }) => {
                  if (marking.object?.id) {
                    if (
                      marking.object.extensions?.[
                        "extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"
                      ]
                    ) {
                      if (marking.object.name) {
                        this.acsMarkings[marking.object.id] = marking.object.name;
                        this.remoteMarkingDefinitions.add(marking.object.id);
                      } else {
                        this.identifyAcs(marking.object);
                        this.remoteMarkingDefinitions.add(marking.object.id);
                      }
                    } else if (
                      marking.object.extensions?.[
                        "extension-definition--dff17fb3-edcb-4f99-ad1b-4b751c95738a"
                      ]
                    ) {
                      this.markingDefinition[marking.object.id] =
                        marking.object.extensions[
                          "extension-definition--dff17fb3-edcb-4f99-ad1b-4b751c95738a"
                        ]["control"]?.toString() ?? "";
                      this.remoteMarkingDefinitions.add(marking.object.id);
                    } else {
                      this.markingDefinition[marking.object.id] = marking.object.name
                        ? marking.object.name
                        : marking.object.id;
                      this.remoteMarkingDefinitions.add(marking.object.id);
                    }
                  }
                });
              }

              localStorage.setItem("acs-type", JSON.stringify(this.acsMarkings));
              localStorage.setItem("objectMarkingRefs", JSON.stringify(this.markingDefinition));
              return res(this.markingDefinition);
            })
            .catch((err) => {
              console.error("Err", err);
              localStorage.setItem("acs-type", JSON.stringify(this.acsMarkings));
              localStorage.setItem("objectMarkingRefs", JSON.stringify(this.markingDefinition));
              return res(this.markingDefinition);
            });
        })
        .catch((_err) => {
          localStorage.setItem("acs-type", JSON.stringify(this.acsMarkings));
          localStorage.setItem("objectMarkingRefs", JSON.stringify(this.markingDefinition));
          return res(this.markingDefinition);
        });
    });
  }

  determineAcs(
    acsObj: AcsExtension,
    usage_permission: string,
    further_sharing: string,
  ): Destination {
    if (
      acsObj.control_set?.formal_determination &&
      acsObj.control_set.formal_determination.includes("PUBREL")
    ) {
      if (usage_permission === "Permit" && further_sharing === "Permit") {
        if (!acsObj.control_set?.shareability || acsObj.control_set?.shareability?.length === 0)
          return "Federal, Public (TLP:CLEAR)";
      }
    }

    if (
      !acsObj.control_set?.formal_determination.includes("PUBREL") &&
      usage_permission === "Deny"
    ) {
      if (acsObj.control_set?.shareability) {
        if (
          acsObj.control_set.shareability.length === 2 &&
          acsObj.control_set.shareability.includes("AIS") &&
          acsObj.control_set.shareability.includes("CISCP")
        ) {
          //Contains both Public and CISCP
          if (further_sharing === "Deny") {
            if (acsObj.further_sharing?.length > 0) {
              if (
                acsObj.further_sharing.every((fsl) => {
                  if (
                    fsl.rule_effect === "permit" &&
                    fsl.sharing_scope.length === 1 &&
                    fsl.sharing_scope.includes("NONFED")
                  )
                    return true;

                  return false;
                })
              ) {
                return "Federal, Public, CISCP (TLP:AMBER)";
              }
            }
          } else {
            return "Federal, Public, CISCP (TLP:GREEN)";
          }
        } else if (
          acsObj.control_set.shareability.length === 1 &&
          acsObj.control_set.shareability.includes("AIS")
        ) {
          //Contains Public
          if (further_sharing === "Deny") {
            if (acsObj.further_sharing?.length > 0) {
              if (
                acsObj.further_sharing.every((fsl) => {
                  if (
                    fsl.rule_effect === "permit" &&
                    fsl.sharing_scope.length === 1 &&
                    fsl.sharing_scope.includes("NONFED")
                  )
                    return true;

                  return false;
                })
              ) {
                return "Federal, Public (TLP:AMBER)";
              }
            }
          } else {
            return "Federal, Public (TLP:GREEN)";
          }
        } else if (
          acsObj.control_set.shareability.length === 1 &&
          acsObj.control_set.shareability.includes("CISCP")
        ) {
          //Contains CISCP
          if (further_sharing === "Deny") {
            if (acsObj.further_sharing?.length > 0) {
              if (
                acsObj.further_sharing.every((fsl) => {
                  if (
                    fsl.rule_effect === "permit" &&
                    fsl.sharing_scope.length === 1 &&
                    fsl.sharing_scope.includes("NONFED")
                  )
                    return true;

                  return false;
                })
              ) {
                return "Federal, CISCP (TLP:AMBER)";
              }
            }
          } else {
            return "Federal, CISCP (TLP:GREEN)";
          }
        }
      }
    }

    return "Federal";
  }

  identifyAcs(acs: StixObject) {
    const acsObj = readAcsExtension(
      acs.extensions?.["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"],
    );

    if (acsObj) {
      const privdefault = acsObj.policy_reference.split("privdefault=")[1] ?? "";
      const sharedefault = acsObj.policy_reference.split("sharedefault=")[1] ?? "";
      let usage_permission;
      let further_sharing;
      if (privdefault.startsWith("permit")) usage_permission = "Permit";
      else usage_permission = "Deny";

      if (sharedefault.startsWith("permit")) further_sharing = "Permit";
      else further_sharing = "Deny";

      this.acsMarkings[acs.id] = this.determineAcs(acsObj, usage_permission, further_sharing);
    }
  }

  /**
   * Query the active TAXII server through the IMX proxy for marking definitions.
   * @returns all matching objects in the global-search response
   */
  getMarkingDefinition(): Promise<QueryStixResponse> {
    const pageSize = Number(this.envService.getConfig("queryResultLimit")) || 100;
    const founds: NonNullable<QueryStixResponse["founds"]> = [];

    return (async () => {
      let from = 0;
      let response: QueryStixResponse;

      while (true) {
        response = await this.taxiiQueryService.queryStix({
          // Keep the trailing slash used by the former `/ext/v1.0/search/` request.
          query: "/",
          globalSearchEnabled: true,
          global: {
            query: "type.keyword:marking-definition",
            from,
            size: String(pageSize),
          },
        });

        const page = response.founds ?? [];
        founds.push(...page);
        from += page.length;

        if (page.length === 0) break;

        const hasMore =
          response.total !== undefined ? from < response.total : response.more === true;
        if (!hasMore) break;
      }

      return { ...response, founds };
    })();
  }

  /**
   * API roots and collections of the Default TAXII server, used to resolve display labels
   * for results that were searched on Default regardless of which server is selected.
   * Label lookup only - collections are not filtered by permission, since the caller is
   * naming collections the search already returned rather than choosing a publish target.
   * @returns roots as `{ apiPath, title, childRoot, collections }`, or an empty array if Default is unreachable
   */
  async getDefaultServerRootsForLabels(): Promise<any[]> {
    if (this.defaultRootsForLabels) return this.defaultRootsForLabels;

    if (!this.envService.getConfigObj("taxiiServer", "url")) {
      await this.envService.wait("taxiiServer");
    }

    const base = `${this.envService.getConfigObj("taxiiServer", "url")}taxii/${this.envService.getConfigObj("taxiiServer", "apiVersion")}/`;
    const headers = new HttpHeaders().set("Accept", "application/taxii+json;version=2.1");

    const roots = [];

    try {
      const discovery: any = await lastValueFrom(
        this.httpClient.get(`${base}taxii2/`, { headers }),
      );

      for (const rootURL of discovery?.api_roots ?? []) {
        const apiPath = this.taxiiService.rootPathFromUrl(rootURL);
        if (!apiPath) continue;

        try {
          const rootInfo: any = await lastValueFrom(
            this.httpClient.get(`${base}${apiPath}/`, { headers }),
          );
          const collectionsInfo: any = await lastValueFrom(
            this.httpClient.get(`${base}${apiPath}/collections/`, { headers }),
          );

          roots.push({
            apiPath: apiPath,
            title: rootInfo?.["title"],
            childRoot: `${base}${apiPath}/`,
            collections: collectionsInfo?.collections ?? [],
          });
        } catch (cause) {
          const e = toApiError(cause);
          console.error("Unable to read API root from the Default server: ", apiPath, e.message);
          continue;
        }
      }
    } catch (cause) {
      const e = toApiError(cause);
      console.error("Unable to reach the Default server for duplicate object labels: ", e.message);
      return [];
    }

    this.defaultRootsForLabels = roots;
    return roots;
  }

  /**
   * End of Server Config code.
   */

  sendData(data: any) {
    this.subject.next(data);
  }

  clearData() {
    this.subject.next(null);
  }

  getData(): Observable<any> {
    return this.subject.asObservable();
  }

  sendIceStatus(status: boolean) {
    this.iceStatus.next(status);
  }

  sendMBEStatus(status: boolean) {
    this.mbeStatus.next(status);
  }

  getIceStatus(): Observable<boolean> {
    return this.iceStatus.asObservable();
  }

  getMBEStatus(): Observable<boolean> {
    return this.mbeStatus.asObservable();
  }

  async addComponent(component: any, validate?: boolean) {
    //Modal properties like registry values will not properly store in IndexedDB since the values are a map and we're adding properties to it.
    //Stringifying it and parsing it fixes this issue.
    component = JSON.parse(JSON.stringify(component));
    if (this.origID == "zzz" + component["id"]) {
      this.origID = "";
    } else if (this.origID != "" && this.origID?.substring(0, 3) == "zzz") {
      this.origID = this.origID.substring(3);
      this.newID = component["id"];
      this.promptDelete = this.findAllTransitiveReferences(this.origID);
    }

    if (validate) {
      for (let prop in component) {
        if (Array.isArray(component[prop]) && component[prop].length === 0) {
          delete component[prop];
        }
      }

      let report: ReturnType<typeof validateStix> = { errors: [] };
      this.uploadErrors = "";

      report = validateStix(component);

      if (report.errors.length != 0) {
        let path: any = report.errors[0]["path"];
        if (path.length == 0) {
          path = report.errors[0]["instance"]["type"];
        }
        let message: string = report.errors[0]["message"];
        let err = `${component.id}: ${path} ${message}\n`;

        for (let i = 1; i < report.errors.length; i++) {
          path = report.errors[i]["path"];
          if (path.length == 0) {
            path = report.errors[i]["instance"]["type"];
          }
          message = report.errors[i]["message"];

          err = `${err}${path} ${message}\n`;
        }
        err = err + "~~~~~\n\n";

        this.uploadError = err;
        console.error("validation failed");
      }
    }

    const existing = await db.imxCache.where("id").equals(component.id).first();
    try {
      await db.imxCache.put({
        id: component.id,
        index: existing?.index ?? this.imxCacheIndex++,
        object: component,
      });
      this.addIdentity(component);
      await this.updateReportObjRef(component.id, "add");
      return true;
    } finally {
      await this.updateMarkingDef();
    }
  }

  addIdentity(component: any): void {
    if (component.type === "identity") {
      let ids =
        JSON.parse(localStorage.getItem("identities")!) || JSON.parse(JSON.stringify({ arr: [] }));
      ids.arr = ids.arr.filter((id: { id: string }) => id["id"] !== component["id"]);
      ids.arr.push(component);
      localStorage.setItem("identities", JSON.stringify(ids));
    }
  }

  selectorValidation(): void {
    let validSelectors = [];
    for (let selectors of this.granularMarkingSelectors) {
      validSelectors.push(selectors);
    }
    for (let x in this.granularMarkings) {
      let currentS = this.granularMarkings[x]["selectors"] || [];
      for (let a in currentS) {
        if (validSelectors.includes(currentS[a])) {
        } else {
          this.granularMarkings = this.granularMarkings.filter(
            (obj) => obj !== this.granularMarkings[x],
          );
          this.selectorValidation();
        }
      }
    }
  }

  // Finds all objects that reference targetId, plus any objects that reference
  // *those* objects, and so on. For example, deleting a domain-name will find
  // observed-data objects that reference it, AND relationship objects that
  // reference those observed-data objects.
  findAllTransitiveReferences(targetId: string): any[] {
    const affectedObjects: any[] = [];
    const seen = new Set<string>([targetId]);
    let idsToCheck: string[] = [targetId];

    while (idsToCheck.length > 0) {
      const directRefs = this.findObjectsReferencing(idsToCheck, seen);
      affectedObjects.push(...directRefs);
      idsToCheck = directRefs.map((obj) => obj.id);
    }

    return affectedObjects;
  }

  // Returns all bundle objects that contain any of the given IDs and haven't
  // already been seen. Marks found objects as seen to avoid duplicates.
  private findObjectsReferencing(ids: string[], seen: Set<string>): any[] {
    const found: any[] = [];
    for (const obj of this.bundle.objects) {
      if (seen.has(obj.id)) continue;
      const objString = JSON.stringify(obj);
      if (ids.some((id) => objString.includes(id))) {
        seen.add(obj.id);
        found.push(obj);
      }
    }
    return found;
  }

  async removeComponent(id: string): Promise<void> {
    if (id.substring(id.length - 2) == "--") return;

    const wasEditing = this.isEditing;
    let target: any;
    let remove: any[] = []; // Deprecated

    let userAcs = localStorage.getItem("user-acs");
    if (userAcs) {
      if (JSON.parse(userAcs).id === id) localStorage.removeItem("user-acs");
    }

    target = await this.db.imxCache.where("id").equals(id).toArray();
    if (target.length === 0) return;

    target = target[0].object;
    // If the object being removed is an Extension Definition
    if (target["type"] && target["type"] == "extension-definition") {
      this.toplevelProperties = target["extension_properties"] || [];
      //remove = this.removeExtensionDefChildren(id, target);
      this.removeExtensionDefChildren(id, target);
    }
    remove.push(target["id"]);

    for (let obj of this.bundle.objects) {
      if (
        obj.type === "report" &&
        obj.id !== target.id &&
        obj.object_refs &&
        obj.object_refs.includes(target.id)
      ) {
        obj.object_refs = obj.object_refs.filter((obj: string) => obj !== target.id);
        await this.addComponent(obj);
      }
    }

    await db.imxCache.where("id").equals(id).delete();

    if (
      target["type"] &&
      target["type"] == "marking-definition" &&
      target.extensions &&
      target.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"]
    ) {
      await this.updateAcsMark(target.id);
    }

    const removedBundle = await this.db.imxCache.orderBy("index").toArray();
    const newBundle = removedBundle.map((obj) => obj.object);
    this.bundle.objects = newBundle.filter((obj) => STIX_OBJECTS_LIST.includes(obj.type));
    this.customObjects = newBundle.filter((obj) => !STIX_OBJECTS_LIST.includes(obj.type));

    if (!wasEditing) {
      this.promptDelete = this.findAllTransitiveReferences(target.id);
    }

    const reportsToNotTrack = JSON.parse(localStorage.getItem("reportsToNotTrack") ?? "null");

    if (reportsToNotTrack)
      localStorage.setItem(
        "reportsToNotTrack",
        JSON.stringify(reportsToNotTrack.filter((elem: string) => elem !== id)),
      );
    else localStorage.setItem("reportsToNotTrack", JSON.stringify([]));

    // When an existing object is removed from the bundle update the object_refs array in the Report object by removing its id.
    await this.updateReportObjRef(id, "remove");

    this.imxCacheIndex =
      removedBundle.length > 0 ? removedBundle[removedBundle.length - 1].index + 1 : 1;

    // Remove from language contents array if contents' component is removed
    const contentIndex = this.languageContentsArrays.findIndex((c) => c.key === id);

    if (contentIndex > -1) {
      this.languageContentsArrays.splice(contentIndex, 1);
    }

    // Remove Identity object from identities local storage
    if (id.includes("identity--") && id != this.envService.getConfigObj("default_identity", "id")) {
      let ids =
        JSON.parse(localStorage.getItem("identities")!) || JSON.parse(JSON.stringify({ arr: [] }));
      ids.arr = ids.arr.filter((identity: { id: string }) => identity["id"] !== id);
      localStorage.setItem("identities", JSON.stringify(ids));
    }
  }

  removeExtensionDefChildren(
    id: string,
    currObject: any,
    type?: string,
    queue?: boolean,
    targetObjID?: any,
  ): any[] {
    let remove: any[] = []; // Deprecated
    for (let i in this.customObjects) {
      let obj = this.customObjects[i];
      if (
        (!targetObjID || targetObjID == obj["id"]) &&
        obj["extensions"] &&
        obj["extensions"][id]
      ) {
        if (queue) {
          if (!type || type == obj["extensions"][id]["extension_type"]) {
            let arr = [id, currObject, obj["id"]];
            if (this.deletionQueue.indexOf(arr) == -1)
              // No duplicates
              this.deletionQueue.push(arr);
            // Can NOT return here in case there are multiple objects that use the Extension Definition
          }
        } else {
          // Queues children Custom Objects to be removed
          if (obj["extensions"][id]["extension_type"].substring(0, 4) == "new-") {
            remove.push(obj["id"]);
            this.removedCustomObj.push(obj); // Tracking so that it can be updated in BundleComponent
          }

          // Removes Property Extensions
          else if (obj["extensions"][id]["extension_type"] == "property-extension") {
            // Removes the Extension (and Extensions itself if now empty)
            delete obj["extensions"][id];
            if (JSON.stringify(obj["extensions"]).length == 2) delete obj["extensions"];
          }

          // Removes Toplevel Property Extensions
          else if (obj["extensions"][id]["extension_type"] == "toplevel-property-extension") {
            // Removes the Toplevel Properties
            let props = this.toplevelProperties; // Possible Extension Properties
            for (let prop of props) {
              delete obj[prop];
            }

            // Removes the Extension (and Extensions itself if now empty)
            delete obj["extensions"][id];
            if (JSON.stringify(obj["extensions"]).length == 2) delete obj["extensions"];
          } else {
            console.error(
              "Oops - this is not a valid Extension Type: " +
                obj["extensions"][id]["extension_type"],
            );
          }
        }
      }
    }
    return remove;
  }

  getObjectFromID(id: string): any {
    for (let obj of this.bundle.objects.concat(this.customObjects)) {
      if (obj["id"] == id) {
        return obj;
      }
    }
    return undefined;
  }

  removeFromIdentityLocalStorage(id: string): void {
    let idStorage: any = localStorage.getItem("identities");
    if (idStorage) {
      try {
        idStorage = JSON.parse(idStorage);
        const idStorageIndex = idStorage.arr.findIndex(
          (idStorage: { id: string }) => idStorage.id === id,
        );
        if (idStorageIndex !== -1) {
          idStorage.arr.splice(idStorageIndex, 1);
          localStorage.setItem("identities", JSON.stringify(idStorage));
        }
      } catch (cause) {
        const e = toApiError(cause);
        console.error("Error parsing saved identities with message: ", e);
      }
    }
  }

  refreshBundle(newId = true, id: string | null = null): Bundle {
    this.bundle = new Bundle(this.bundle.objects);
    if (newId) {
      this.bundle.id = `bundle--${uuidV4()}`;
    } else {
      if (!id) throw new Error("A bundle ID is required when preserving its version");
      this.bundle.id = id;
    }

    return this.bundle;
  }

  clearBundle(): void {
    this.updateMarkingDef();
    this.unmarkBundleObjectsAsPublished(this.bundle);
    this.bundle = new Bundle([]);
    this.customObjects = [];
    this.externalReferences = [];
    this.granularMarkings = [];
    this.extensions = [];
    this.contents = [];
    this.objectMarkingReferences = [];
    this.reportName = "";
    this.imxCacheIndex = 1;
    db.imxCache.clear();

    localStorage.removeItem("hasAnalyst1Evidence");
    localStorage.removeItem("evidence");
    localStorage.removeItem("acs-type");
    localStorage.removeItem("user-acs");
    localStorage.removeItem("report-name");
    localStorage.removeItem("identities");
    localStorage.setItem("identity", this.envService.getConfigObj("default_identity", "id"));
  }

  cleanEmptyString() {}

  getUUIDFrIdContributingProperties(componentData: Record<string, unknown> & { type?: string }) {
    const namespace = "00abedb4-aa42-466c-9c01-fed23315a9b7";
    let uuidString: Record<string, unknown> = {};

    this.idContributingProperties = IdContributingProperties;
    let index = this.idContributingProperties.findIndex(
      (obj) => Object.keys(obj)[0] === componentData.type,
    );

    if (index > -1 && componentData.type) {
      for (let prop of this.idContributingProperties[index][componentData.type] ?? []) {
        if (prop === "hashes") {
          let hashes = this.stringArrays.get("hashes") || [];
          let hashFound = false;
          const hashOrder = ["MD5", "SHA-1", "SHA-256", "SHA-512"];

          const hashObj: Record<string, string> = {};

          hashes.forEach((hash: string) => {
            const split = hash.split(": ");
            hashObj[split[0]] = split[1];
          });

          hashOrder.forEach((hash) => {
            if (hashFound) return;

            if (hashObj[hash]) {
              hashFound = true;
              uuidString["hashes"] = { [hash]: hashObj[hash] };
            }
          });

          if (!hashFound && hashes?.length > 0) {
            let temp = hashes[0].split(": ");
            uuidString["hashes"] = { [temp[0]]: temp[1] };
          }

          continue;
        }

        if (prop === "values" && componentData.type === "windows-registry-key") {
          uuidString[prop] = componentData["values"];
          continue;
        }
        if (prop === "language_contents" && componentData.type === "language-content") {
          uuidString[prop] = componentData[prop];
          continue;
        }

        if (componentData.type === "network-traffic") {
          if (prop === "protocols") {
            uuidString[prop] = this.stringArrays.get("protocols");
            continue;
          } else if (prop === "start" && componentData[prop]) {
            uuidString[prop] = new Date(String(componentData[prop])).toISOString();
            continue;
          } else if (prop === "end" && componentData[prop]) {
            uuidString[prop] = new Date(String(componentData[prop])).toISOString();
            continue;
          } else if (prop === "src_port") {
            uuidString[prop] = parseInt(String(componentData[prop]), 10);
            continue;
          } else if (prop === "dst_port") {
            uuidString[prop] = parseInt(String(componentData[prop]), 10);
            continue;
          } else if (prop === "extensions") {
            if (this.extensions.length == 0) continue;

            const extensions: Record<string, unknown> = {};
            for (const extension of this.extensions) {
              for (const extProp in extension) {
                extensions[extProp] = extension[extProp];
              }
            }

            uuidString[prop] = extensions;
            continue;
          }
        }

        if (prop === "account_type" && componentData.type === "user-account") {
          if (componentData[prop]) {
            uuidString[prop] = Array.isArray(componentData[prop])
              ? componentData[prop][0]
              : componentData[prop];
          }
          continue;
        }

        if (prop === "number") {
          uuidString[prop] = Number(componentData[prop]);
          continue;
        }

        if (prop === "url_value" && componentData.type === "url") {
          uuidString["value"] = componentData[prop];
          continue;
        }

        if (componentData.type === "observed-string") {
          if (prop === "purpose") {
            uuidString[prop] = Array.isArray(componentData[prop])
              ? componentData[prop][0]
              : componentData[prop];
            continue;
          }
          if (prop === "value") {
            uuidString[prop] = componentData[prop];
            continue;
          }
        }

        if (componentData[prop] !== "") {
          uuidString[prop] = componentData[prop];
        }
      }
    }

    for (const key in uuidString) {
      if (
        uuidString[key] === "" ||
        Number.isNaN(uuidString[key]) ||
        uuidString[key] == undefined ||
        uuidString[key] == null ||
        (Array.isArray(uuidString[key]) && uuidString[key].length == 0) ||
        JSON.stringify(uuidString) == "{}"
      )
        delete uuidString[key];
    }
    if (!Object.keys(uuidString).length) {
      return uuidV4();
    } else {
      const serialized = canonicalize(uuidString);
      if (serialized === undefined) throw new Error("Cannot canonicalize STIX ID properties");
      return uuidV5(serialized, namespace);
    }
  }

  getUUIDFrIdContributingPropertiesVT(
    componentData: Record<string, unknown> & { type?: string; hashes?: Record<string, string> },
  ) {
    const namespace = "00abedb4-aa42-466c-9c01-fed23315a9b7";
    let uuidString: Record<string, unknown> = {};

    this.idContributingProperties = IdContributingProperties;
    let index = this.idContributingProperties.findIndex(
      (obj) => Object.keys(obj)[0] === componentData.type,
    );

    if (index > -1 && componentData.type) {
      (this.idContributingProperties[index][componentData.type] ?? []).forEach((prop: string) => {
        if (prop === "hashes") {
          const hashOrder = ["MD5", "SHA-1", "SHA-256", "SHA-512"];
          let hashFound = false;

          hashOrder.forEach((hash) => {
            if (hashFound) return;

            if (componentData.hashes?.[hash]) {
              hashFound = true;
              uuidString["hashes"] = { [hash]: componentData["hashes"][hash] };
            }
          });

          if (!hashFound) {
            const key = Object.keys(componentData.hashes ?? {})?.[0];

            if (key) uuidString["hashes"] = { [key]: componentData.hashes?.[key] };
          }

          return;
        }

        if (prop === "number") {
          uuidString[prop] = Number(componentData[prop]);
          return;
        }

        // VT url SCOs store the value under `value`; the id-contributing prop is `url_value`.
        // Bridge it the same way the non-VT id path does, so each URL gets a distinct id.
        if (prop === "url_value" && componentData.type === "url") {
          if (componentData["value"] !== undefined) uuidString["value"] = componentData["value"];
          return;
        }

        if (componentData[prop] !== "") {
          uuidString[prop] = componentData[prop];
        }
      });
    }

    if (!Object.keys(uuidString).length) {
      return uuidV4();
    } else {
      const serialized = canonicalize(uuidString);
      if (serialized === undefined) throw new Error("Cannot canonicalize STIX ID properties");
      return uuidV5(serialized, namespace);
    }
  }

  convertLanguageContentsToObject(
    contents: { lang: string; fieldName?: string; fields: JsonObject }[],
  ): Record<string, JsonObject> {
    const result: Record<string, JsonObject> = {};
    for (const content of contents) {
      const fragment = new Content(content.lang, content.fieldName, content.fields).toString();
      const decoded: unknown = JSON.parse(`{${fragment}}`);
      if (isJsonObject(decoded)) {
        for (const [language, fields] of Object.entries(decoded)) {
          if (isJsonObject(fields)) result[language] = { ...result[language], ...fields };
        }
      }
    }
    return result;
  }

  convertLanguageContentsToRawData(contents: Record<string, JsonObject>): {
    lang: string;
    fields: JsonObject;
  } {
    const fields: JsonObject = {};
    for (const [language, values] of Object.entries(contents)) {
      for (const [property, value] of Object.entries(values))
        fields[`[${language}] ${property}`] = value;
    }
    return { lang: Object.keys(contents).join(", "), fields };
  }

  setLanguageContentsArray() {
    this.languageContentsArrays = [];
    this.bundle.objects.forEach((obj) => {
      if (obj.type === "language-content" && obj.contents) {
        let contentTmp: { key: string; value: { lang: string; fields: JsonObject }[] } = {
          key: "",
          value: [],
        };
        contentTmp.key = obj.id;
        if (Array.isArray(obj.contents)) contentTmp.value = obj.contents;
        else contentTmp.value.push(this.convertLanguageContentsToRawData(obj.contents));
        this.languageContentsArrays.push(contentTmp);
      }
    });
  }

  convertLanguageContentsToArray(component: any) {
    const contentIndex = this.languageContentsArrays.findIndex((c) => c.key === component.id);

    if (contentIndex > -1 && !Array.isArray(component.contents)) {
      component.contents = this.languageContentsArrays[contentIndex].value;
      this.languageContentsArrays.splice(contentIndex, 1);
    }
  }

  getCustomObjects(): any[] {
    return this.customObjects;
  }

  isCustomObject(obj: any): boolean {
    let temp = JSON.stringify(obj["extensions"]);
    const typeRegex = new RegExp(/^.*"(new-s[drc]o)".*$/);
    return typeRegex.test(temp);
  }

  // The reason for the copy is that if we edit component directly, we edit the bundle because of the linkages going on.
  getJsonDisplayForComponent(component: StixObject): StixObject {
    let copy = Object.assign({}, component); // Create a copy for displaying purposes

    if (Array.isArray(copy.contents) && copy.contents.length > 0) {
      let contentsString = "";

      for (let i = 0; i < copy.contents.length; i++) {
        let newContent = new Content();
        newContent.lang = copy.contents[i].lang;
        newContent.fields = copy.contents[i].fields;
        newContent.fieldName = copy.contents[i].fieldName ?? "";
        contentsString += "{" + newContent.toString() + "},";
      }

      contentsString = contentsString.slice(0, -1); // Remove the last comma
      copy.contents = JSON.parse(`[ ${contentsString} ]`);
    }

    return copy;
  }

  /**
   * Currently just returns the input with '-' turned to ' ' and each word title cased
   *
   * @param str
   * @returns
   */
  toTitle(str: string): string {
    return str.replace(/-/g, " ").replace(/\w\S*/g, function (txt) {
      return (txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase())
        .replace(/C&c/g, "C&C")
        .replace(/Xss/g, "XSS");
    });
  }

  getComponentDisplay(component: any): string {
    if (component.type) {
      let componentDisplay = "";

      switch (component.type) {
        case "artifact": {
          if (component.payload_bin) {
            if (component.hashes) {
              const keys = Object.keys(component.hashes);
              componentDisplay = component.hashes[keys[0]];
            } else componentDisplay = component.id;
          } else componentDisplay = component.url;
          break;
        }
        case "autonomous-system": {
          componentDisplay = `${component.number} ${component.name ? "(" + component.name + ")" : ""}`;
          break;
        }
        case "directory": {
          componentDisplay = component.path;
          break;
        }
        case "email-message": {
          componentDisplay = `${component.subject ? component.subject : `No Subject Included: (${component.id})`}`;
          break;
        }
        case "file": {
          if (component.name) componentDisplay = component.name;
          else if (component.hashes)
            componentDisplay = `${Object.keys(component.hashes)[0]}: ${component.hashes[Object.keys(component.hashes)[0]]}`;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "domain-name":
        case "email-addr":
        case "url":
        case "ipv4-addr":
        case "ipv6-addr":
        case "mac-addr": {
          componentDisplay = component.value;
          break;
        }
        case "impact":
          componentDisplay = component.impact_category
            ? component.impact_category.charAt(0).toUpperCase() + component.impact_category.slice(1)
            : `(${component.id})`;
          if (component.impact_category && component.criticality)
            componentDisplay += ` (${component.criticality})`;
          break;
        case "mutex":
        case "software": {
          componentDisplay = component.name;
          break;
        }
        case "process": {
          if (component.pid) componentDisplay = component.pid;
          else if (component.cwd) componentDisplay = component.cwd;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "relationship": {
          if (component.source_ref && component.target_ref) {
            let sourceRefObject = this.bundle.objects.filter(
              (obj) => obj.id === component.source_ref,
            );
            let targetRefObject = this.bundle.objects.filter(
              (obj) => obj.id === component.target_ref,
            );
            let sourceDisplay =
              sourceRefObject.length > 0
                ? this.getComponentDisplay(sourceRefObject[0])
                : component.source_ref;
            let targetDisplay =
              targetRefObject.length > 0
                ? this.getComponentDisplay(targetRefObject[0])
                : component.target_ref;
            let relationship_type = component.relationship_type;
            componentDisplay = `${sourceDisplay} ${relationship_type} ${targetDisplay}`;
          } else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "user-account": {
          if (component.user_id) componentDisplay = component.user_id;
          else if (component.account_login) componentDisplay = component.account_login;
          else if (component.display_name) componentDisplay = component.display_name;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "windows-registry-key": {
          if (component.key) componentDisplay = component.key;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "x509-certificate": {
          if (component.subject) componentDisplay = component.subject;
          else if (component.serial_number) componentDisplay = component.serial_number;
          else if (component.hashes)
            componentDisplay = `${Object.keys(component.hashes)[0]}: ${component.hashes[Object.keys(component.hashes)[0]]}`;
          else if (component.issuer) componentDisplay = component.issuer;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "observed-string": {
          if (component.value) componentDisplay = component.value;
          break;
        }
        default:
          return component.name ? component.name : `<NO NAME> (${component.id})`;
      }

      return componentDisplay;
    } else return component.name ? component.name : "<NO NAME>";
  }

  getBaseURLs() {
    let baseAdminURL = !this.envService.getConfigObj("adminServer", "apiVersion")
      ? this.envService.getConfigObj("adminServer", "url") + "admin/"
      : this.envService.getConfigObj("adminServer", "url") +
        "admin/" +
        this.envService.getConfigObj("adminServer", "apiVersion") +
        "/";
    let baseTaxiiURL = !this.envService.getConfigObj("taxiiServer", "apiVersion")
      ? this.envService.getConfigObj("taxiiServer", "url") + "taxii/"
      : this.envService.getConfigObj("taxiiServer", "url") +
        "taxii/" +
        this.envService.getConfigObj("taxiiServer", "apiVersion") +
        "/";

    return {
      baseAdminURL,
      baseTaxiiURL,
    };
  }

  getComponentId(component: any, i: number, j: number, k: number): string {
    let result = `${this.getComponentDisplay(component)}${i}${j}${k}`;

    return result;
  }

  getTlpOptions(version: string) {
    let tempOptions = [];
    let tlpOptions: TlpOption[] = [];
    switch (version) {
      case "v1":
        tempOptions = TLP_OPTIONS;
        break;
      case "v2":
        tempOptions = TLP20_OPTIONS;
        break;
      default:
        tempOptions = TLP20_OPTIONS;
        break;
    }

    for (let option of tempOptions) {
      let found = false;
      if (this.getGuided()) {
        for (let disabledColor of this.envService.getConfigObj("tlp_config", "disabledTlpColors")) {
          if (version === disabledColor.version && option.name === disabledColor.name) {
            found = true;
          }
        }
      }

      if (!found) {
        let keyArray = option.name.split(":");
        let keyArray2 = keyArray[1].split("+");
        let css = `${keyArray[0]}-${keyArray2[0]} `;

        for (let i in keyArray2) {
          keyArray2[i] = keyArray2[i].toLowerCase();
          let firstLetter = keyArray2[i][0].toUpperCase();
          keyArray2[i] = `${firstLetter}${keyArray2[i].substring(1, keyArray2[i].length)}`;
        }
        let name = `${keyArray2.join("+")} ${keyArray[0]}`;
        let tlpShortHand = option.name.replace(":", "");
        tlpShortHand = tlpShortHand.replace("+", "");
        tlpOptions.push({
          key: option.name,
          value: option.id,
          name: name,
          css: css,
          description: "description" in option ? String(option.description) : undefined,
          short: tlpShortHand,
        });
      }
    }
    return tlpOptions;
  }

  getCurrentTlp(marking_ref: string) {
    for (let option of TLP_OPTIONS) {
      if (option.id === marking_ref) {
        let result: any = option;
        result.version = "v1";
        return result;
      }
    }
    for (let option of TLP20_OPTIONS) {
      if (option.id === marking_ref) {
        let result: any = option;
        result.version = "v2";
        return result;
      }
    }

    return undefined;
  }

  clearTlpPerVersion(version: string) {
    const tlpOptions = version === "v1" ? TLP_OPTIONS : TLP20_OPTIONS;
    const refIndex = this.objectMarkingReferences.findIndex((o) => {
      return tlpOptions.find((tlpOpt) => tlpOpt.id === o);
    });
    if (refIndex >= 0) {
      this.objectMarkingReferences.splice(refIndex, 1);
    }
  }

  populateCreatedByRef(): StixObject[] {
    let ids = JSON.parse(JSON.stringify({ arr: [] }));
    if (localStorage.getItem("identities")) {
      try {
        ids =
          JSON.parse(localStorage.getItem("identities")!) ||
          JSON.parse(JSON.stringify({ arr: [] }));
      } catch (cause) {
        const e = toApiError(cause);
        console.error("Error parsing saved identities with message: ", e);
        localStorage.removeItem("identities");
      }
    }
    let arr = ids.arr;
    const temp = this.bundle.objects;
    for (let i = 0; i < temp.length; i++)
      if (temp[i].id.includes("identity--"))
        if (!arr.find((a: { id: string }) => a.id === temp[i].id)) arr.push(temp[i]);

    return arr;
  }

  populateEmailAddressRef() {
    return this.bundle.objects.filter((obj) => obj.id.startsWith("email-addr"));
  }

  populateUserAccountRef() {
    return this.bundle.objects.filter((obj) => obj.id.startsWith("user-account"));
  }

  populateSightingOfRef() {
    const regex = new RegExp(
      /^(\w[-[a-z0-9]+]*)--[0-9a-f]{8}-[0-9a-f]{4}-[45][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    let invalid_list = SCO_LIST.slice(); //Can only be an SDO or custom (not any other object type)
    invalid_list.push(
      "relationship",
      "sighting",
      "language-content",
      "marking-definition",
      "extension-definition",
      "bundle",
    );
    let arr = [];
    const temp = this.bundle.objects;
    for (let i = 0; i < temp.length; i++) {
      const matches = temp[i].id.match(regex);
      if (matches && invalid_list.indexOf(matches[1]) == -1) arr.push(temp[i].id);
    }
    return arr;
  }

  capitalizeFirstLetter(word: string) {
    return word.charAt(0).toUpperCase() + word.slice(1);
  }

  generateHTTPError(e: unknown): string {
    if (e) {
      e = e.toString();
    }
    let errMessage = "";
    if (
      this.taxiiService.selectedTaxiiServer != "default" &&
      this.taxiiService.selectedTaxiiServer != "a1" &&
      this.taxiiService.selectedTaxiiServer != "raw"
    ) {
      errMessage =
        " Reach out to server admin or create a support request using the link in the bottom right for further assistance.";
    } else {
      errMessage =
        " Please create a support request using the link in the bottom right for further assistance.";
    }

    switch (e) {
      case "0":
        errMessage =
          "Could not reach server - Try double checking your url/credentials and refreshing the page." +
          errMessage;
        break;
      case "200":
      case "201":
      case "202":
        errMessage =
          "Success! Please file a request through the help portal if you can see this message";
        break;
      case "400":
        errMessage = "Bad Request - Double check url/syntax and try again." + errMessage;
        break;
      case "401":
        errMessage = "Unauthorized - Please confirm your credentials and try again." + errMessage;
        break;
      case "403":
        errMessage =
          "Resource Forbidden - Confirm url and credentials if you believe this is a mistake." +
          errMessage;
        break;
      case "404":
        errMessage = "Page Not Found - Confirm your url and try again." + errMessage;
        break;
      case "405":
        errMessage =
          "Method Not Allowed - The targeted resource does not allow for this operation." +
          errMessage;
        break;
      case "410":
        errMessage = "Gone - The specified resource is no longer available." + errMessage;
        break;
      case "412":
        errMessage = "Precondition Failed - Request is missing required headers." + errMessage;
        break;
      case "413":
        errMessage =
          "Payload Too Large - Request is larger than permitted by the server." + errMessage;
        break;
      case "414":
        errMessage =
          "URI Too Long - Request url is longer than permitted by the server." + errMessage;
        break;
      case "418":
        errMessage = "I'm a Teapot - The server refuses the attempt to brew coffee with a teapot.";
        break;
      case "501":
        errMessage = "Not Implemented - The server does not support this request." + errMessage;
        break;
      case "502":
        errMessage = "Bad Gateway" + errMessage;
        break;
      case "503":
        errMessage =
          "Service Unavailable - Server may be overloaded or down for maintenance" + errMessage;
        break;
      case "504":
        errMessage = "Gateway Timeout" + errMessage;
        break;
      case "511":
        errMessage = "Network Authentication Required" + errMessage;
        break;
      default:
        break;
    }
    return errMessage;
  }

  setGuided(guided: string | boolean) {
    localStorage.setItem("isGuided", String(guided));
    this.guidedUI = guided === true || guided === "true";
  }

  getGuided() {
    const guided = localStorage.getItem("isGuided");
    this.guidedUI = guided === "true";
    return this.guidedUI;
  }

  setLocalStorage(name: string, value: string | boolean) {
    localStorage.setItem(name, String(value));
  }

  getLocalStorage(name: string) {
    return localStorage.getItem(name);
  }

  getSandbox() {
    let getDiscoveryURL = "";

    let httpHeaders = new HttpHeaders().set("Accept", "*/*");

    getDiscoveryURL = `${this.envService.getConfigObj("taxiiServer", "url")}admin/${this.envService.getConfigObj("adminServer", "apiVersion") + "/"}sandbox/`;

    this.getCertHeader(httpHeaders).then((header) => {
      try {
        this.httpClient.get(getDiscoveryURL, { headers: header }).subscribe((data: any) => {
          this.sandbox = null;
          if (data && data.length > 0) {
            this.sandbox = data[data.length - 1];
          }
        });
      } catch (cause) {
        const e = toApiError(cause);
        let _errMessage = `Unable to get query results.\nError code [${e.status}]`;
        return;
      }
    });
  }

  getUnassignedObjects() {
    const bundle = this.bundle.objects.filter((o) => {
      if (o.object_marking_refs && o.object_marking_refs.length > 0) {
        let unassigned = true;
        o.object_marking_refs.forEach((omr: string) => {
          let foundTLP;
          foundTLP = this.getTlpOptions("v2").find((opt) => opt.value === omr);
          if (!foundTLP) foundTLP = this.getTlpOptions("v1").find((opt) => opt.value === omr);
          if (foundTLP) {
            unassigned = false;
          }
        });

        return unassigned;
      }
      return true;
    });

    this.customObjects.forEach((o) => {
      if (o.object_marking_refs && o.object_marking_refs.length > 0) {
        let unassigned = true;
        o.object_marking_refs.forEach((omr: string) => {
          let foundTLP;
          foundTLP = this.getTlpOptions("v2").find((opt) => opt.value === omr);
          if (!foundTLP) foundTLP = this.getTlpOptions("v1").find((opt) => opt.value === omr);
          if (foundTLP) {
            unassigned = false;
          }
        });

        if (unassigned) return bundle.push(o);
        else return null;
      }
      return bundle.push(o);
    });

    return bundle;
  }

  countTLP() {
    const tlpCounts: { tlp: TlpOption; count: number }[] = [];

    const assignedObjMarkingRefObjs = this.bundle.objects.filter(
      (o) => o.object_marking_refs && o.object_marking_refs.length > 0,
    );

    this.customObjects.forEach((o) => {
      if (o.object_marking_refs && o.object_marking_refs.length > 0)
        assignedObjMarkingRefObjs.push(o);
    });

    const tlpOptionsList = [this.getTlpOptions("v2"), this.getTlpOptions("v1")];
    tlpOptionsList.forEach((tlpOptions) =>
      tlpOptions.forEach((tlpOpt) => {
        let count = 0;
        assignedObjMarkingRefObjs.filter((assignedObj) => {
          const foundIndex = assignedObj.object_marking_refs.findIndex(
            (omr: string) => omr === tlpOpt.value,
          );
          if (foundIndex > -1) {
            count++;
          }
        });
        tlpCounts.push({
          tlp: tlpOpt,
          count,
        });
      }),
    );
    return tlpCounts;
  }

  getTlpStyle(tlp: string) {
    switch (tlp) {
      case "TLP:CLEAR":
        return "tlp-clear-bundle";
      case "TLP:GREEN":
        return "tlp-green-bundle";
      case "TLP:AMBER":
        return "tlp-amber-bundle";
      case "TLP:AMBER+STRICT":
        return "tlp-amber-bundle";
      case "TLP:RED":
        return "tlp-red-bundle";
      case "TLP:WHITE":
        return "tlp-white-bundle";
      default:
        return "";
    }
  }

  addString(entry: string, key: string): void {
    if (this.stringArrays.has(key)) {
      const newStringArray = this.stringArrays.get(key)!;
      if (newStringArray.indexOf(entry) == -1) {
        newStringArray.push(entry);
        this.stringArrays.set(key, newStringArray);
      }
    } else this.stringArrays.set(key, [entry]);
  }

  deleteString(entry: string, key: string) {
    let curr = this.stringArrays.get(key);
    if (!curr) {
      return;
    }
    curr = curr.filter((obj) => obj !== entry);
    this.stringArrays.set(key, curr);
    if (key == "extension_types") {
      let subKey = key.substring(0, 7);
      switch (subKey) {
        case "new-sdo":
        case "new-sro":
        case "new-sco":
          break;
      }

      if (this.isEditing) {
        const id = this.currentID;
        const currObject = this.getObjectFromID(id);
        this.removeExtensionDefChildren(id, currObject, entry, true);
      }
    }
  }

  unmarkBundleObjectsAsPublished(_bundle: any) {
    let published_objects = JSON.parse(localStorage.getItem("new_version_objects") ?? "null") || [];
    let previous_published_objects =
      JSON.parse(localStorage.getItem("previous_new_version_objects") ?? "null") || [];
    for (let pre of previous_published_objects) {
      published_objects = published_objects.filter((obj: string) => obj !== pre);
    }
    localStorage.setItem("new_version_objects", JSON.stringify(published_objects));
  }

  async updateAcsMark(id: string): Promise<boolean> {
    const objects = await db.imxCache.toArray();
    const versions: unknown = JSON.parse(localStorage.getItem("new_version_objects") ?? "null");
    for (const record of objects) {
      const object = record.object;
      if (!Array.isArray(object.object_marking_refs)) continue;
      if (Array.isArray(versions) && versions.includes(object.id))
        object.modified = new Date().toISOString();
      object.object_marking_refs = object.object_marking_refs.filter(
        (markingId: string) => markingId !== id,
      );
      if (object.object_marking_refs.length === 0) delete object.object_marking_refs;
    }
    await db.imxCache.bulkPut(objects);
    return true;
  }

  async updateReportObjRef(_refid = "", _flag = ""): Promise<boolean> {
    const reportObjects = await db.imxCache.where("id").startsWithIgnoreCase("report").toArray();
    if (reportObjects.length > 0) {
      const objectsToAdd = reportObjects.map((object) => ({
        id: object.id,
        index: object.index,
        object: object.object,
      }));
      await db.imxCache.bulkPut(objectsToAdd);
    }
    return true;
  }

  getCert(header: HttpHeaders, cb: (header: HttpHeaders) => void) {
    if (this.certFound === true) {
      const newHeader = header.set("Authorization", this.cert);
      cb(newHeader);
      return;
    } else if (this.certFound === false) {
      cb(header);
      return;
    }
    if (this.taxiiService.selectedTaxiiServer !== "default") {
      cb(header);
      return;
    }

    let httpHeaders = new HttpHeaders();

    this.httpClient
      .get<any>(this.envService.imxServerUrl + "/cert", { headers: httpHeaders })
      .subscribe(
        (res) => {
          if (res.data) {
            const newHeader = header.set("Authorization", res.data.pkcs10);
            this.cert = res.data.pkcs10;
            this.certFound = true;
            cb(newHeader);
          } else {
            this.certFound = false;
            cb(header);
          }
        },
        (_err) => {
          this.certFound = false;
          cb(header);
        },
      );
  }

  async getCertHeader(header: HttpHeaders) {
    try {
      if (this.certFound === true) {
        const newHeader = header.set("Authorization", this.cert);
        return newHeader;
      } else if (this.certFound === false) {
        return header;
      }
      if (this.taxiiService.selectedTaxiiServer !== "default") {
        return header;
      }

      let httpHeaders = new HttpHeaders();

      const res: any = await lastValueFrom(
        this.httpClient.get<any>(this.envService.imxServerUrl + "/cert", { headers: httpHeaders }),
      );

      if (res.data) {
        const newHeader = header.set("Authorization", res.data.pkcs10);
        this.cert = res.data.pkcs10;
        this.certFound = true;
        return newHeader;
      } else {
        this.certFound = false;
        return header;
      }
    } catch (cause) {
      const _err = toApiError(cause);
      this.certFound = false;
      return header;
    }
  }

  showTimezoneAndOffset(timezone: string) {
    return `${timezone} - (GMT${moment.tz(timezone).format("Z")})`;
  }

  convertToUTC(prop_name: string, time: string | number | Date) {
    if (!time) return null;

    time = new Date(time);
    let utc = moment.tz(this.timezones[prop_name]).format("Z");

    let _result = {};

    if (utc !== "") {
      return new Date(`${time.toString().substring(0, 24)} ${utc}`);
    }

    return time;
  }

  getServerValidationTooltip(validation: any = "") {
    let tooltip = "";
    switch (validation.checkLenientValue) {
      case "DONT_CHECK_CUSTOM_OBJECTS": {
        tooltip =
          "The STIX specification has deprecated custom objects in favor of the extension mechanism. By default, the server fails those deprecated objects. Selecting pass would allow the deprecated custom object to be published; the returned status message will NOT include any mention of this potential issue.";
        break;
      }
      case "DONT_CHECK_CUSTOM_PROPERTIES": {
        tooltip =
          "The STIX specification has deprecated custom properties within objects in favor of the extension mechanism. By default, the server fails objects with custom properties. Selecting pass would allow objects with custom properties to be published; the returned status message will NOT include any mention of this potential issue.";
        break;
      }
      case "DONT_CHECK_DUPLICATES": {
        tooltip =
          "The TAXII specification does not provide direction on the server action when presented with a previously received object. By default, the server fails identical objects. Selecting pass would allow identical objects to be published; the returned status message will NOT include any mention of this potential issue. In the absence of other leniencies, objects with the same global identifier but different content will NOT replace the existing content.";
        break;
      }
      case "DONT_CHECK_NA_COMMONS": {
        tooltip =
          "The STIX specification identifies common object members that are not applicable to specific object types. By default, objects having members identified in the specification as not applicable will be identified in the status message but will still be accepted. Selecting pass allows members like Created By Ref in SCOs.";
        break;
      }
      case "DONT_CHECK_REVOKED": {
        tooltip =
          "The STIX specification requires that once a version of an object is submitted that has the revoked member true, no further versions of the objects are allowed. By default, objects with unique versions submitted after one with revoked set will be identified in the status message but still accepted. Selecting pass informs the server to accept other-versioned objects.";
        break;
      }
      case "DONT_EXTENSION_VALIDATE": {
        tooltip =
          "Custom extension are defined within extension-definiion objects; these objects have a schema member which indicates a JSON Schema with which the object content can be validated. The server recognizes incoming objects with extensions, attempts to locate the definition, follows the definition to the schema, and then, by default, validates the object content against the JSON Schema. By default, server would fail missing schema and invalid object with the status message but still return accepted. Selecting pass prevents all attempts at validating extension content; the dangerous implication is that downstream machine interpretation of the content will be broken.";
        break;
      }
      case "DONT_RESPECT_CREATOR": {
        tooltip =
          "The best practices document strongly indicates that only the originating creator of an object can issue updated versions. By default, the server will note created_by_ref conflicts on object versions, but objects will be accepted. Selecting pass prevents status messages (and object failures) and forces the server to ignore created_by_ref inter-version conflicts.";
        break;
      }
      case "DONT_MITRE_VALIDATE": {
        tooltip =
          "By default, server enforces MITRE validations: https://github.com/oasis-open/cti-stix-validator; non-compliant objects (in the opinion of MITRE) will be noted, but the object will be accepted in the form presented. Selecting pass means server would bypass this check.";
        break;
      }
      case "DONT_REMOVE_EMPTY_ARRAYS": {
        tooltip =
          "The STIX specification is clear that members of type array whose values are empty are NOT to be included (in the serialized form). By default, in the interest of being inclusive, the server would remove empty arrays and return notes. Selecting fail means server would note empty array values and fail.";
        break;
      }
      case "DONT_TRIM_URLS": {
        tooltip =
          "The STIX specification is clear that members of type URL must be valid URI values. By default, in the interest of being inclusive, the server would trim leading and trailing whitespaces and return notes. Selecting fail means server would note malformed URLs and fail. This is also applied to other input fields as well for consistency.";
        break;
      }
      case "REPLACE_SCOS": {
        tooltip =
          "By default, SCOs with previously seen ids are flagged as duplicates. Selecting this field indicates SCOs with previously seen ids should replace previous.";
        break;
      }
      default:
        break;
    }
    return tooltip;
  }

  /**
   * Search for existing objects similar to the one being built.
   * @param component the object to search duplicates for
   * @param useDefaultServer when true, search the Default TAXII server instead of the currently selected one
   * @returns Observable HTTP Request, or null when the object has nothing searchable
   */
  checkDuplicates(
    component: StixObject,
    useDefaultServer = false,
  ): Observable<QueryStixResponse> | null {
    let valueString = "";

    switch (component.type) {
      case "artifact": {
        if (component.url) {
          valueString = `url.keyword:"${component.url}"`;
        } else if (component.payload_bin) {
          valueString = `payload_bin.keyword:"${component.payload_bin}"`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "ipv4-addr": {
        if (component.value) {
          valueString = `value.keyword:${component.value}`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "ipv6-addr": {
        if (component.value) {
          valueString = `value.keyword:"${component.value}"`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "identity": {
        if (component.name) {
          valueString = `name.keyword:"${component.name}"`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "vulnerability": {
        if (component.name) {
          valueString = `name.keyword:${component.name}`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "autonomous-system": {
        if (component.number) {
          valueString = `number:${component.number}`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "directory": {
        if (component.path) {
          valueString = `path.keyword:"${component.path}"`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "domain-name": {
        if (component.value) {
          valueString = `value.keyword:${component.value}`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "email-addr": {
        if (component.value) {
          valueString = `value.keyword:${component.value}`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "email-message": {
        if (component.from_ref) {
          valueString = `from_ref.keyword:${component.from_ref}`;
        } else if (component.subject) {
          valueString = `subject.keyword:${component.subject}`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "file": {
        if (component.hashes) {
          valueString = `(`;

          // Hashes
          let hashes = Object.entries(component.hashes);
          hashes.forEach((h, i) => {
            valueString += `hashes.${h[0]}.keyword:${h[1]}`;
            if (i < hashes.length - 1) {
              valueString += " OR ";
            }
          });

          valueString += `)`;
        }
        break;
      }
      case "mac-address": {
        if (component.value) {
          valueString = `value.keyword:${component.value}`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "mutex": {
        if (component.name) {
          valueString = `name.keyword:${component.name}`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "network-traffic": {
        if (component.src_ref) {
          valueString = `src_ref.keyword:${component.src_ref}`;
        } else if (component.dst_ref) {
          valueString = `dst_ref.keyword:${component.dst_ref}`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "process": {
        if (component.command_line) {
          valueString = `command_line.keyword:${component.command_line}`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "software": {
        if (component.name) {
          valueString = `name.keyword:${component.name}`;
        }

        if (component.cpe) {
          if (valueString) {
            valueString += " OR ";
          }
          valueString += `cpe.keyword:"${component.cpe}"`;
        }

        if (component.id) {
          if (valueString) {
            valueString += " OR ";
          }
          valueString += `id.keyword:${component.id}`;
        }
        break;
      }
      case "url": {
        if (component.value) {
          valueString = `value.keyword:"${component.value}"`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "user-account": {
        if (component.account_type) {
          valueString = `account_type.keyword:${component.account_type}`;
        }

        if (component.user_id) {
          if (valueString) {
            valueString += " OR ";
          }
          valueString += `user_id.keyword:${component.user_id}`;
        }

        if (component.account_login) {
          if (valueString) {
            valueString += " OR ";
          }
          valueString += `account_login.keyword:${component.account_login}`;
        }

        if (component.id) {
          if (valueString) {
            valueString += " OR ";
          }
          valueString += `id.keyword:${component.id}`;
        }
        break;
      }
      case "window-registry-key": {
        if (component.key) {
          valueString = `key.keyword:${component.key}`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "x509-certificate": {
        if (component.serial_number) {
          valueString = `serial_number.keyword:${component.serial_number}`;
        } else if (component.hashes) {
          valueString = `(`;

          // Hashes
          let hashes = Object.entries(component.hashes);
          hashes.forEach((h, i) => {
            valueString += `hashes.${h[0]}.keyword:${h[1]}`;
            if (i < hashes.length - 1) {
              valueString += " OR ";
            }
          });

          valueString += `)`;
          break;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      case "attack-pattern":
      case "malware":
      case "threat-actor":
      case "campaign":
      case "course-of-action": {
        if (component.name) {
          valueString = `name.keyword:"${component.name}"`;
        }
        break;
      }
      case "relationship": {
        valueString = ``;

        if (component.source_ref) {
          valueString += `source_ref.keyword:${component.source_ref}`;
        }

        if (component.target_ref) {
          if (valueString.includes("source_ref")) {
            valueString += " AND ";
          }
          valueString += `target_ref.keyword:${component.target_ref}`;
        }

        if (component.relationship_type) {
          if (valueString.includes("source_ref") || valueString.includes("target_ref")) {
            valueString += " AND ";
          }
          valueString += `relationship_type.keyword:${component.relationship_type}`;
        }

        if (component.id) {
          if (valueString) {
            valueString += " OR ";
          }
          valueString += `id.keyword:${component.id}`;
        }
        break;
      }
      case "sighting": {
        if (component.sighting_of_ref) {
          valueString = `sighting_of_ref.keyword:${component.sighting_of_ref}`;
        }

        if (component.id) {
          if (valueString) {
            valueString += " OR ";
          }
          valueString += `id.keyword:${component.id}`;
        }
        break;
      }
      case "location": {
        if (component.name) {
          valueString = `name.keyword:"${component.name}"`;
        } else if (component.country) {
          valueString = `country.keyword:${component.country}`;
        } else if (component.city) {
          valueString = `city.keyword:"${component.city}"`;
        } else {
          valueString = `id.keyword:${component.id}`;
        }
        break;
      }
      default: {
        valueString = `id.keyword:${component.id}`;
      }
    }

    let request = `type.keyword:${component.type}`;
    if (valueString) {
      request = `${request} AND (${valueString})`;
      return this.searchTaxii(request, useDefaultServer ? "default" : undefined);
    }

    return null;
  }

  checkReferences(component: { id: string }) {
    if (component.id === this.envService.getConfigObj("default_identity", "id")) {
      return undefined;
    }
    return this.searchTaxii(
      `object_refs.keyword:${component.id} OR source_ref.keyword:${component.id} OR target_ref.keyword:${component.id}`,
    );
  }

  checkId(componentId: string) {
    return this.searchTaxii(`id.keyword:${componentId}`);
  }

  /**
   * Run a global search on a TAXII server through the IMX server.
   * @param query search query, e.g. `id.keyword:indicator--...`
   * @param target TAXII server to search; defaults to the selected one
   * @returns a cold observable of the search response; unsubscribing cancels the request
   */
  private searchTaxii(query: string, target?: string): Observable<QueryStixResponse> {
    return new Observable((subscriber) => {
      const controller = new AbortController();
      this.taxiiQueryService
        .queryStix(
          { query: "/", globalSearchEnabled: true, global: { query }, target },
          controller.signal,
        )
        .then(
          (res) => {
            subscriber.next(res);
            subscriber.complete();
          },
          (err) => subscriber.error(err),
        );
      return () => controller.abort();
    });
  }

  async fetchObjectsByIds(
    ids: string[],
    root: string,
    collection: string,
    useDefaultServer = false,
  ): Promise<any[]> {
    const server = useDefaultServer ? this.envService.getConfig("taxiiServer") : this.taxiiServer;
    const headers = useDefaultServer
      ? new HttpHeaders()
          .set("Accept", "application/taxii+json;version=2.1")
          .set("Authorization", `Basic ${btoa(server.username + ":" + server.password)}`)
      : this.httpHeaders;

    const objects = [];

    for (const id of ids) {
      const getURL = `${server.url}taxii/${this.envService.getConfigObj("taxiiServer", "apiVersion")}/${root}/collections/${collection}/objects/?match[id]=${id}`;

      try {
        const resp = await lastValueFrom(
          this.httpClient.get<any>(getURL, { headers: headers, observe: "response" }),
        );
        const obj = resp.body?.["objects"]?.[0];
        if (obj) objects.push(obj);
      } catch (cause) {
        const err = toApiError(cause);
        console.error("Unable to get object by ID: %s, Error code: %s", id, err?.status);
      }
    }

    return objects;
  }

  deleteProp(key: string): void {
    this.toplevel = this.toplevel.filter((p) => p[0] != key);
  }

  setReportName(reportName: string): void {
    this.reportName = reportName;
    localStorage.setItem("report-name", reportName);
  }

  getCuiDisplay(
    extension: {
      control?: unknown;
      categories?: string[];
      subcategories?: string[];
      disseminations?: string[];
    },
    id: string,
  ): string {
    let cui = typeof extension.control === "string" ? extension.control : "";

    if (extension.categories && extension.categories.length > 0) {
      cui += "//";

      let cat = "";

      extension.categories.forEach((category: string) => {
        if (cat) cat += "/";

        cat += category;
      });

      cui += cat;
    }

    if (extension.subcategories && extension.subcategories.length > 0) {
      cui += "//";

      let subcat = "";

      extension.subcategories.forEach((subcategory: string) => {
        if (subcat) subcat += "/";

        subcat += subcategory;
      });

      cui += subcat;
    }

    if (extension.disseminations && extension.disseminations.length > 0) {
      cui += "//";

      let diss = "";

      extension.disseminations.forEach((dissemination: string) => {
        if (diss) diss += "/";

        diss += dissemination;
      });

      cui += diss;
    }

    if (cui === "CUI" || cui === "CONTROLLED") cui += ` (${id})`;

    return cui;
  }
}
