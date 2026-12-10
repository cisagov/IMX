import {
  Component,
  ComponentRef,
  EventEmitter,
  Input,
  OnInit,
  Output,
  ViewChild,
  ViewContainerRef,
  ChangeDetectionStrategy,
  OnDestroy,
} from "@angular/core";
import { EnvService } from "@app/env-service/env.service";
import { STIXObjectTypes } from "../constants";
import {
  faArrowLeft,
  faSearch,
  faFilter,
  faArrowRight,
  faEdit,
  faFileArchive,
  faFileImport,
  faCaretUp,
  faFileExport,
  faTrash,
  faLink,
  faAngleDown,
  faAngleUp,
} from "@fortawesome/free-solid-svg-icons";
import { StixService } from "@app/stix-service.service";
import { AdditionalFiltersComponent } from "../additional-filters/additional-filters.component";
import { DateTimeAdapter } from "@danielmoncada/angular-datetime-picker";
import { SCO_LIST } from "@app/models/sco_list";
import { db } from "@app/db.service";
import { Router } from "@angular/router";
import { ViewportScroller } from "@angular/common";
import { throwError } from "rxjs";
import { RelationshipDialogComponent } from "../relationship-dialog/relationship-dialog.component";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { MatDialog } from "@angular/material/dialog";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { PreviewComponent } from "../preview/preview.component";
import { sort as sortUtils } from "../utils";
import { TaxiiCollection, toApiError } from "../../types/api";
import { ConnectedRoot, ManifestEntry, QueryObject } from "../types";
import { StixObject } from "../../types/stix";
import { AuthService } from "@app/auth/auth.service";
import { TaxiiService } from "@app/taxii-service/taxii.service";
import { TaxiiQueryService } from "../taxii-query.service";

interface QueryParams {
  addedAfter: string;
  limit: string;
  next: string;
  id: string;
  type: string[];
  version: "last" | "first" | "all" | "<value>" | "";
  specific_version: string;
  specification_version: string;
  more: boolean;
  date_added_last: string;
}

/**
 * Query view of the search page. Searches one collection of the selected API root or, with
 * `globalSearch`, the whole TAXII server, and lists the matching STIX objects with actions to
 * preview, export, delete, version, revoke or add them to a bundle.
 */
@Component({
  selector: "app-taxii-query",
  standalone: false,
  templateUrl: "./taxii-query.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ["./taxii-query.component.css", "../taxii-search.component.css"],
})
export class TaxiiQueryComponent implements OnInit, OnDestroy {
  @Input() public globalSearch = false;

  @Output() public selectGlobalSearch: EventEmitter<boolean>;

  @ViewChild("viewContainerRef", { read: ViewContainerRef }) protected VCR!: ViewContainerRef;

  protected readonly faLink = faLink;
  protected readonly faArrowRight = faArrowRight;
  protected readonly faArrowLeft = faArrowLeft;
  protected readonly faSearch = faSearch;
  protected readonly faFilter = faFilter;
  protected readonly faEdit = faEdit;
  protected readonly faFileArchive = faFileArchive;
  protected readonly faAddToBundle = faFileImport;
  protected readonly faFileExport = faFileExport;
  protected readonly faCaretUp = faCaretUp;
  protected readonly faTrash = faTrash;
  protected readonly faAngleDown = faAngleDown;
  protected readonly faAngleUp = faAngleUp;

  protected readonly typeOptions = STIXObjectTypes;
  protected readonly scoList = SCO_LIST;

  protected existingCISAIdentity = "";
  protected readonly versions = ["last", "first", "all", "<value>"];
  protected isSpecificVersion: boolean = false;
  protected isOmitRevoked = false;
  protected queryParams: QueryParams = {
    addedAfter: "",
    limit: this.envService.getConfig("queryResultLimit") + "",
    next: "",
    id: "",
    type: [] as string[],
    version: "",
    specific_version: "",
    specification_version: "",
    more: false,
    date_added_last: "",
  };
  protected objectsQueryResults: QueryObject[] = [];
  protected exportObjects: QueryObject[] = [];
  protected loadingExport: boolean = false;
  protected disableExport: boolean = true;
  protected isLoadingStix = false;
  protected objectsQueryErrorURL = "";
  protected sortKey = "";
  protected isAllCheckboxSelected = false;
  protected componentsReferences = Array<ComponentRef<AdditionalFiltersComponent>>();
  protected manifestsQueryResults: ManifestEntry[] = [];
  protected isLoadingStixNext = false;
  protected manifestsQueryError = "";
  protected addFilters: boolean = false;
  protected localTimezone: string = "";
  protected selectedObjects: string[] = [];
  protected selectedCollection: string[] | undefined;

  private selectedOptions = new Set<string>();
  private activeMenuItem: "objects" | "manifests" = "objects";
  private openNewWindow: boolean = true;
  private nextAddedAfter: string = "";
  private objectsCount: number = 0;
  private unsortedQueryResults: QueryObject[] = [];
  private objectsQueryError = "";
  private objectReturnedCount: number = 0;
  private globalSearchTerm = "";
  private globalSearchPage = 1;
  private globalQueryBody = "";
  private queryString = "";
  private child_unique_key: number = 0;
  private publishedDict: Record<string, number> = {};

  /** Aborted on destroy so a search still in progress stops sending requests. */
  private readonly destroyed = new AbortController();

  constructor(
    protected readonly authService: AuthService,
    protected readonly stixService: StixService,
    protected readonly taxiiService: TaxiiService,
    protected readonly queryService: TaxiiQueryService,
    private readonly announcementService: AnnouncementService,
    private readonly dateTimeAdapter: DateTimeAdapter<Date>,
    private readonly envService: EnvService,
    private readonly relationshipDialog: MatDialog,
    private readonly modalService: NgbModal,
    private readonly router: Router,
    private readonly scroller: ViewportScroller,
  ) {
    this.selectGlobalSearch = new EventEmitter();

    dateTimeAdapter.setLocale("en-US");
  }

  /**
   * Start with no object types selected, read the local time zone and the default identity, sort
   * the object type options alphabetically, and clear the result limit on the AIS server
   */
  public ngOnInit(): void {
    this.selectNone();
    this.getTimeZone();

    this.existingCISAIdentity = this.envService.getConfigObj("default_identity", "id");
    this.isAllCheckboxSelected = false;
    this.selectedCollection = this.typeOptions.sort(function (a, b) {
      let nameA = a.toLowerCase(),
        nameB = b.toLowerCase();
      if (nameA < nameB)
        //sort string ascending
        return -1;
      if (nameA > nameB) return 1;
      return 0; //default return value (no sorting)
    });

    if (this.taxiiService.selectedTaxiiServer == "ais") {
      this.queryParams.limit = "";
    }
  }

  /**
   * Cancel any search still in progress and clear the selected API root and collection
   */
  public ngOnDestroy(): void {
    this.destroyed.abort();
    this.taxiiService.resetSelections();
  }

  //Protected functions

  /**
   * Add an object to the bundle and open the bundle editor (or the guided editor) in a new tab.
   * The object's ID is recorded under `new_version_objects` in local storage.
   * @param stixObject object from the results table
   */
  protected addObject(stixObject: QueryObject): void {
    let tempI = stixObject.ogI;
    delete stixObject.ogI;
    this.stixService.addComponent(stixObject);

    const new_version_objects = JSON.parse(localStorage.getItem("new_version_objects") ?? "null");
    if (!new_version_objects)
      localStorage.setItem("new_version_objects", JSON.stringify([stixObject.id]));
    if (new_version_objects) {
      if (!new_version_objects.includes(stixObject.id)) {
        new_version_objects.push(stixObject.id);
      }
      localStorage.setItem("new_version_objects", JSON.stringify(new_version_objects));
    }

    let url = null;
    if (this.stixService.getGuided()) {
      url = this.router.serializeUrl(this.router.createUrlTree(["/guided/"]));
    } else {
      url = this.router.serializeUrl(this.router.createUrlTree(["/bundle/"]));
    }

    if (this.openNewWindow) {
      url = url + "?new_version=true";
      window.open(url, "_blank");
    } else {
      // Route using same tab, used for debugging
      this.router.navigate([url], { queryParams: { new_version: true } });
    }

    stixObject.ogI = tempI;
  }

  /**
   * Return to the info view, clearing the selected API root and collection
   */
  protected back() {
    this.taxiiService.resetSelections();
    this.selectGlobalSearch.emit(false);
  }

  /**
   * Check or uncheck every result row to match the header checkbox
   * @param ev change event of the header checkbox
   */
  protected checkAllCheckBox(ev: Event) {
    const target = ev.target as HTMLInputElement;
    this.objectsQueryResults.forEach((x) => (x.checked = target.checked));
    this.unsortedQueryResults.forEach((x) => (x.checked = target.checked));
  }

  /**
   * Remove every advanced filter row
   */
  protected clearFilterComponent() {
    this.componentsReferences.forEach((childComponentRef) => {
      childComponentRef.destroy();
    });

    this.componentsReferences = [];
  }

  /**
   * Add an advanced filter row and give it the means to remove itself
   */
  protected createFilterComponent() {
    let childComponentRef = this.VCR.createComponent(AdditionalFiltersComponent);

    let childComponent = childComponentRef.instance;
    childComponent.unique_key = ++this.child_unique_key;
    childComponent.parentRef = {
      remove: (key) => this.remove(key),
      queryParams: this.queryParams,
    };

    // add reference for newly created component
    this.componentsReferences.push(childComponentRef);
  }

  /**
   * Open the relationship dialog with the selected objects as options; the first two selected are
   * the initial source and target. On confirm, navigate to the relationship form with the chosen
   * pair.
   */
  protected createRelationship(): void {
    let options = [];

    for (let id of this.selectedObjects) {
      for (let object of this.objectsQueryResults) {
        if (object.id === id) {
          options.push(object);
        }
      }
    }

    let source = options[0];
    let target = options[1];

    const dialogRef = this.relationshipDialog.open(RelationshipDialogComponent, {
      data: { options: options, source: source, target: target, from: "query" },
      panelClass: "imx-modal",
      width: "600px",
      maxHeight: "85vh",
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result) this.router.navigateByUrl("/add-component/relationship", { state: result });
    });
  }

  /**
   * Delete every checked object from the TAXII server and remove it from the results. A deleted
   * identity is also removed from the identities saved in local storage.
   */
  protected deleteSelectedObjects(): void {
    this.objectsQueryResults.forEach((stixObject) => {
      if (stixObject.checked) {
        if (stixObject.type === "identity") {
          const savedIdentities = localStorage.getItem("identities");
          if (savedIdentities) {
            try {
              const idStorage: { arr: Pick<StixObject, "id">[] } = JSON.parse(savedIdentities);
              const idStorageIndex = idStorage.arr.findIndex(
                (identity) => identity.id === stixObject.id,
              );
              if (idStorageIndex !== -1) {
                idStorage.arr.splice(idStorageIndex, 1);
                localStorage.setItem("identities", JSON.stringify(idStorage));
              }
            } catch (e) {
              console.error("Error parsing saved identities with message: ", e);
              localStorage.removeItem("identities");
            }
          }
        }
        this.objectsQueryResults = this.objectsQueryResults.filter((h) => h !== stixObject);
        this.unsortedQueryResults = this.objectsQueryResults;
        this.queryService
          .deleteStix(stixObject.id, stixObject.modified)
          .then(() => this.isAllCheckBoxChecked());
      }
    });
  }

  /**
   * Open an object's form in a new tab to create a new version of it. The object's `modified` time
   * is set to now, and custom objects open the custom object form.
   * @param stixObject object from the results table
   */
  protected async editObject(stixObject: QueryObject): Promise<void> {
    let tempI = stixObject.ogI;
    delete stixObject.ogI;

    let custom = this.stixService.isCustomObject(stixObject);

    // Set Modified with current time for new_version
    if (stixObject.modified) {
      stixObject.modified = new Date().toISOString();
    }

    this.stixService.objectFromClient = stixObject;
    await db.saveItemBeingEdited(stixObject);

    let url;
    if (!custom) {
      url = this.router.serializeUrl(
        this.router.createUrlTree(["/add-component/" + stixObject.type]),
      );
    } else {
      url = this.router.serializeUrl(this.router.createUrlTree(["/custom-object"]));
    }

    if (this.openNewWindow) {
      url = url + "?new_version=true";
      window.open(url, "_blank");
    } else {
      // Route using same tab, used for debugging
      this.router.navigate([url], { queryParams: { new_version: true } });
    }

    stixObject.ogI = tempI;
  }

  /**
   * Download results as `export.csv` or `export.json`. Results from earlier pages of the same
   * search are included.
   *
   * The CSV holds name, type, user provided published, published, created and modified. The JSON
   * holds the STIX objects, without the manifest published time this page attaches to them.
   * @param value the rows currently in the results table
   * @param format file format to download
   */
  protected export(value: QueryObject[], format: "CSV" | "JSON") {
    let filename = "export.";
    let data = "";

    switch (format) {
      case "CSV":
        data = "";
        filename += "csv";

        let top: string[] = [];
        switch (this.activeMenuItem) {
          case "manifests":
            top = ["id", "date_added", "version", "media_type"];
            break;
          case "objects":
            top = ["name", "type", "user_provided_published", "published", "created", "modified"];
            break;
        }

        data += top.join(",") + "\n";

        if (this.exportObjects.length !== 0) {
          value = value.concat(this.exportObjects);
        }

        value.forEach((obj) => {
          let currentLine = [];

          for (let header of top) {
            switch (header) {
              case "id":
              case "version":
              case "media_type":
              case "type":
                if (obj[header]) {
                  currentLine.push(obj[header]);
                } else {
                  currentLine.push("");
                }
                break;
              case "date_added":
              case "created":
              case "modified":
                if (obj[header]) {
                  currentLine.push(this.reformatCsvDate(obj[header]));
                } else {
                  currentLine.push("");
                }
                break;
              case "user_provided_published":
                if (obj["type"] === "report" && obj.published) {
                  let month = obj["published"].substr(5, 2);
                  let day = obj["published"].substr(8, 2);
                  let year = obj["published"].substr(0, 4);
                  let time = obj["published"].substr(11, 5);

                  if (month.startsWith("0")) month = month.substr(1, 1);

                  let date = `${month}/${day}/${year} ${time}`;

                  currentLine.push(date);
                } else {
                  currentLine.push("");
                }
                break;
              case "published":
                if (obj["type"] === "report" && obj["manifest_published"]) {
                  currentLine.push(this.reformatCsvDate(obj["manifest_published"]));
                } else {
                  currentLine.push(this.reformatCsvDate(this.getPublished(obj)?.date_added));
                }
                break;
              case "name":
                if (obj[header]) {
                  currentLine.push(obj[header].replaceAll(",", ""));
                } else if (obj["value"]) {
                  currentLine.push(obj["value"]);
                } else {
                  currentLine.push(obj["id"]);
                }
                break;
            }
          }

          data += currentLine.join(",") + "\n";
        });
        break;
      case "JSON":
        let tempArr = [];
        for (let obj of value) {
          const tempObj: QueryObject = { ...obj };

          if (tempObj["type"] === "report" && tempObj["manifest_published"]) {
            delete tempObj["manifest_published"];
          } else if (tempObj["type"] !== "report" && tempObj["published"]) {
            delete tempObj["published"];
          }

          tempArr.push(tempObj);
        }

        filename += "json";

        if (this.exportObjects.length !== 0) {
          for (let obj of this.exportObjects) {
            const tempObj: QueryObject = { ...obj };

            if (tempObj["type"] === "report" && tempObj["manifest_published"]) {
              delete tempObj["manifest_published"];
            } else if (tempObj["type"] !== "report" && tempObj["published"]) {
              delete tempObj["published"];
            }

            tempArr.push(tempObj);
          }
        }
        data = JSON.stringify(tempArr);
        break;
    }

    let file = new Blob([data], { type: "text/plain" });
    let a = document.createElement("a"),
      url = URL.createObjectURL(file);
    a.href = url;
    a.download = filename;
    a.click();
    a.remove();
  }

  /**
   * Get the short label for a manifest entry's media type
   * @param obj manifest entry of an object
   * @returns label such as `v2.1`, or `NA` when the media type is unknown
   */
  protected getMediaType(obj: { media_type?: string }) {
    if (obj?.media_type) return `v${obj.media_type.split("version=")[1]}`;
    else return `NA`;
  }

  /**
   * Load the next page of results. The current page is set aside first so an export still includes
   * it. On the AIS server the next page starts after the date added of the last object returned.
   */
  protected getNextObjects(): void {
    if (!this.hasSearchTarget()) return;

    this.sortKey = "";
    this.isLoadingStixNext = true;

    for (let object of this.objectsQueryResults) {
      if (!object["published"]) {
        object["published"] = this.getPublished(object)?.date_added;
      } else {
        object["manifest_published"] = this.getPublished(object)?.date_added;
      }
      this.exportObjects.push(object);
    }

    if (this.taxiiService.selectedTaxiiServer == "ais" && this.nextAddedAfter !== "") {
      this.queryParams.addedAfter = `${this.nextAddedAfter}`;
    }

    this.getObjects(true);
  }

  //TODO: Break down getObjects function into smaller functions
  /**
   * Run the search and fill the results table.
   *
   * Build the TAXII query string (or, for a global search, the search body) from the form and the
   * advanced filters, fetch the matching objects, then fetch the manifest entries that supply each
   * object's published time. Requests stop if the component is destroyed while the search runs.
   * @param nextObjects true to fetch the next page of the current search, false to start a new one
   */
  protected async getObjects(nextObjects: boolean = false) {
    if (!this.hasSearchTarget()) return;

    await this.envService.checkAuth("/query-stix");
    if (this.destroyed.signal.aborted) return;

    this.nextAddedAfter = "";

    if (!nextObjects) {
      this.isLoadingStix = true;
    }

    this.objectsQueryError = "";
    this.objectsQueryErrorURL = "";
    this.objectsQueryResults.splice(0);
    this.unsortedQueryResults = [];
    this.sortKey = "";
    this.objectsCount = 0;
    this.isAllCheckboxSelected = false;

    //Build query param to pass to imx server
    try {
      this.queryParams.type = [...this.selectedOptions];

      if (nextObjects === true) {
        if (!this.globalSearch) {
          if (this.queryParams.next) {
            if (this.queryString.indexOf("next=") != -1) {
              this.queryString =
                this.queryString.substring(0, this.queryString.indexOf("next=") + 5) +
                this.queryParams.next;
            } else {
              if (
                this.queryParams.addedAfter ||
                this.queryParams.type.length > 0 ||
                this.queryParams.id ||
                this.queryParams.limit ||
                this.queryParams.version ||
                this.queryParams.specific_version ||
                this.queryParams.specification_version
              ) {
                this.queryString = this.queryString.concat("&next=" + this.queryParams.next);
              } else {
                this.queryString = this.queryString.concat("?next=" + this.queryParams.next);
              }
            }
          } else {
            if (this.queryString.indexOf("added_after=") != -1) {
              let startIndex = this.queryString.indexOf("added_after=") + 12;
              let endIndex =
                this.queryString.indexOf("&", startIndex) != -1
                  ? this.queryString.indexOf("&", startIndex)
                  : -1;
              if (endIndex != -1) {
                this.queryString =
                  this.queryString.substring(0, startIndex) +
                  this.queryParams.date_added_last +
                  this.queryString.substring(endIndex, this.queryString.length);
              } else {
                this.queryString =
                  this.queryString.substring(0, startIndex) + this.queryParams.date_added_last;
              }
            } else {
              if (
                this.queryParams.type.length > 0 ||
                this.queryParams.id ||
                this.queryParams.limit ||
                this.queryParams.version ||
                this.queryParams.specific_version ||
                this.queryParams.specification_version
              ) {
                this.queryString = this.queryString.concat(
                  "&added_after=" + this.queryParams.date_added_last,
                );
              } else {
                this.queryString = this.queryString.concat(
                  "?added_after=" + this.queryParams.date_added_last,
                );
              }
            }
          }
        } else {
          this.globalSearchPage++;
        }
      } else {
        this.queryString = "";
        this.globalQueryBody = "";
        this.globalSearchPage = 1;

        let firstParamExists = false;

        if (
          this.queryParams.addedAfter !== null &&
          typeof this.queryParams.addedAfter === "object"
        ) {
          if (!this.globalSearch) {
            this.queryString += "?added_after=" + `${this.toISOLocal(this.queryParams.addedAfter)}`;
            firstParamExists = true;
          } else {
            this.globalQueryBody +=
              "created:[" + `${this.toISOLocal(this.queryParams.addedAfter)}` + " TO *]";
          }
        }
        if (this.queryParams.type.length > 0) {
          if (!this.globalSearch) {
            if (firstParamExists === true) {
              this.queryString = this.queryString + "&";
            } else {
              this.queryString = this.queryString + "?";
            }
            this.queryString += `match[type]=`;
            for (let i = 0; i < this.queryParams.type.length; i++) {
              this.queryString += `${this.queryParams.type[i]}${i + 1 == this.queryParams.type.length ? "" : ","}`;
            }
            firstParamExists = true;
          } else {
            if (this.globalQueryBody.length > 0) {
              this.globalQueryBody += " AND ";
            }
            this.globalQueryBody += `type.keyword:`;
            for (let i = 0; i < this.queryParams.type.length; i++) {
              this.globalQueryBody += `${this.queryParams.type[i]}${i + 1 == this.queryParams.type.length ? "" : ","}`;
            }
          }
        }
        if (this.queryParams.id.length > 0) {
          if (firstParamExists === true) {
            this.queryString = this.queryString + "&match[id]=" + this.queryParams.id;
          } else {
            this.queryString = this.queryString + "?match[id]=" + this.queryParams.id;
          }
          firstParamExists = true;
        }
        if (this.queryParams.version.length > 0) {
          if (firstParamExists === true) {
            if (this.queryParams.version === "<value>") {
              if (this.queryParams.specific_version.length > 0) {
                this.queryString += `&match[version]=` + this.queryParams.specific_version;
              } else {
                throwError(
                  () =>
                    new Error(
                      "Please provide the timestamp value of the Version in the Specific Version field.",
                    ),
                );
              }
            } else {
              this.queryString += `&match[version]=` + this.queryParams.version;
            }
            firstParamExists = true;
          } else {
            throwError(
              () => new Error("A request must contain other parameters in addition to Version."),
            );
          }
        }
        if (this.queryParams.limit.length > 0) {
          if (!this.globalSearch) {
            if (firstParamExists === true) {
              this.queryString = this.queryString + "&";
            } else {
              this.queryString = this.queryString + "?";
            }
            this.queryString += `limit=` + this.queryParams.limit;
            firstParamExists = true;
          }
        }
        if (this.queryParams.specification_version.length > 0) {
          if (firstParamExists === true) {
            this.queryString = this.queryString + "&";
          } else {
            this.queryString = this.queryString + "?";
          }
          this.queryString += `match[spec_version]=` + this.queryParams.specification_version;
          firstParamExists = true;
        }

        if (this.componentsReferences.length > 0 && this.addFilters) {
          this.componentsReferences.forEach((cr) => {
            if (
              cr.instance.type === "top-level property" ||
              cr.instance.type === "top-level property of type list" ||
              cr.instance.type === "property within nested structures"
            ) {
              if (firstParamExists === true) {
                this.queryString = this.queryString + "&";
              } else {
                this.queryString = this.queryString + "?";
              }

              let matchType = `match[${cr.instance.attribute}]=`;
              let index = this.queryString.indexOf(matchType);
              if (index >= 0) {
                let newValue = cr.instance.value + ",";
                let prevValue = this.queryString.slice(index + matchType.length);
                this.queryString =
                  this.queryString.slice(0, index + matchType.length) + newValue + prevValue;
              } else {
                this.queryString += matchType + cr.instance.value;
              }
              firstParamExists = true;
            }

            if (cr.instance.type === "relationships") {
              if (firstParamExists === true) {
                this.queryString = this.queryString + "&";
              } else {
                this.queryString = this.queryString + "?";
              }

              let matchType = "match[relationships-all]=";
              let index = this.queryString.indexOf(matchType);
              if (index >= 0) {
                let newValue = cr.instance.value + ",";
                let prevValue = this.queryString.slice(index + matchType.length);
                this.queryString =
                  this.queryString.slice(0, index + matchType.length) + newValue + prevValue;
              } else {
                this.queryString += matchType + cr.instance.value;
              }
              firstParamExists = true;
            }

            if (cr.instance.type === "created by") {
              if (firstParamExists === true) {
                this.queryString = this.queryString + "&";
              } else {
                this.queryString = this.queryString + "?";
              }

              let matchType = "match[created_by_ref]=";
              let index = this.queryString.indexOf(matchType);
              if (index >= 0) {
                let newValue = cr.instance.value + ",";
                let prevValue = this.queryString.slice(index + matchType.length);
                this.queryString =
                  this.queryString.slice(0, index + matchType.length) + newValue + prevValue;
              } else {
                this.queryString += matchType + cr.instance.value;
              }
              firstParamExists = true;
            }

            if (cr.instance.type === "calculations") {
              if (firstParamExists === true) {
                this.queryString = this.queryString + "&";
              } else {
                this.queryString = this.queryString + "?";
              }
              const sign = cr.instance.sign === ">=" ? "gte" : "lte";
              let value: string | Date | null | undefined = null;
              if (
                cr.instance.type === "calculations" &&
                (cr.instance.attribute === "modified" ||
                  cr.instance.attribute === "valid_until" ||
                  cr.instance.attribute === "valid_from")
              ) {
                value = cr.instance.value;
                if (value instanceof Date) {
                  value.setSeconds(0, 0);
                  value = value.toISOString();
                }
              } else {
                value = cr.instance.value;
              }

              let matchType = `match[${cr.instance.attribute}-${sign}]=`;
              let index = this.queryString.indexOf(matchType);
              if (index >= 0) {
                let newValue = cr.instance.value + ",";
                let prevValue = this.queryString.slice(index + matchType.length);
                this.queryString =
                  this.queryString.slice(0, index + matchType.length) + newValue + prevValue;
              } else {
                this.queryString += matchType + value;
              }
              firstParamExists = true;
            }
          });
        }
      }
    } catch (caught) {
      const e = toApiError(caught);
      this.objectsQueryError = `**Error Name: ${e.name} Error Message: ${e.message}**`;
      this.isLoadingStix = false;

      this.announcementService.show("Error querying", this.objectsQueryError, "error", false);
    }

    this.loadingExport = true;
    this.disableExport = true;

    //Query for STIX objects from TAXII
    try {
      if (!this.globalSearch) {
        try {
          const resp = await this.queryService.queryStix(
            {
              query: this.queryString,
              globalSearchEnabled: false,
              global: null,
            },
            this.destroyed.signal,
          );

          try {
            this.nextAddedAfter = resp.headers.get("X-TAXII-Date-Added-Last") || "";
          } catch {
            this.nextAddedAfter = "";
          }

          this.objectReturnedCount = 0;

          try {
            if (resp["objects"]) {
              this.objectsQueryResults = new Array();
              this.manifestsQueryResults = new Array();
              this.publishedDict = {};

              await this.getPublishedDate();

              if (this.isOmitRevoked == true) {
                for (let i = 0; i < resp["objects"].length; i++) {
                  if (resp["objects"][i]["revoked"] !== true) {
                    this.objectsQueryResults.push(resp["objects"][i]);
                    this.publishedDict[resp["objects"][i].id] = this.objectsCount;
                    this.objectsCount++;
                  }
                }
              } else {
                for (let i = 0; i < resp["objects"].length; i++) {
                  this.objectsQueryResults.push(resp["objects"][i]);
                  this.publishedDict[resp["objects"][i].id] = this.objectsCount;
                  this.objectsCount++;
                }
              }

              this.loadingExport = false;
              this.disableExport = false;
              this.isLoadingStixNext = false;

              if (resp["more"] && resp["more"] === true) {
                this.queryParams.more = resp["more"];
                if (resp["next"]) {
                  this.queryParams.next = resp["next"];
                } else {
                  const dateAddedLast = resp.headers.get("X-TAXII-Date-Added-Last");
                  if (dateAddedLast) this.queryParams.date_added_last = dateAddedLast;
                }
              } else {
                this.queryParams.more = false;
              }
            } else {
              this.objectsQueryError =
                "No objects were returned by the TAXII server. Check your parameters and try again";
              this.loadingExport = false;
            }
          } catch (caught) {
            const e = toApiError(caught);
            this.objectsQueryError = `**Error Name: ${e.name}, Error Message: ${e.message}**`;
            return;
          }

          this.isLoadingStix = false;
        } catch (err: any) {
          this.isLoadingStix = false;
          let status = err.status;
          if (!status) {
            status = err.http_status;
          }
          let errMessage = `Error code [${err.status}]: ${this.stixService.generateHTTPError(err.status)}`;
          if (
            err.error.title &&
            err.error.description &&
            err.error.description.length > 0 &&
            err.error.title.length > 0
          ) {
            errMessage = err.error.title + " - " + err.error.description;
          }
          const errCode = err.status == "0" ? "CORS/Firewall" : err.status;
          console.error("Unable to get query results. Error code: %s, URL: %s ", errCode, err.url);
          this.objectsQueryError = errMessage;
        }
      } else {
        if (this.globalSearchTerm) {
          if (this.globalQueryBody.length > 0) this.globalQueryBody += " AND ";
          this.globalQueryBody += `"${this.globalSearchTerm}"`;
        }

        if (this.globalQueryBody.length === 0) {
          for (const type of this.typeOptions) {
            if (this.globalQueryBody.length > 0) this.globalQueryBody += " OR ";
            this.globalQueryBody += "type.keyword: " + type;
          }
        }

        try {
          const resp = await this.queryService.queryStix(
            {
              query: this.queryString,
              globalSearchEnabled: true,
              global: {
                query: this.globalQueryBody,
                from: (this.globalSearchPage - 1) * Number(this.queryParams.limit),
                size: this.queryParams.limit,
              },
            },
            this.destroyed.signal,
          );

          this.objectReturnedCount = 0;
          try {
            if (resp?.founds) {
              this.objectsQueryResults = new Array();
              this.manifestsQueryResults = new Array();
              this.publishedDict = {};

              if (this.isOmitRevoked == true) {
                for (let i = 0; i < resp.founds.length; i++) {
                  if (typeof resp.founds[i].object["revoked"] !== "undefined") {
                    if (resp.founds[i].object["revoked"] !== true) {
                      this.objectsQueryResults.push(resp.founds[i].object);
                      this.publishedDict[resp.founds[i].object.id] = this.objectsCount;
                      this.objectsCount++;
                      try {
                        for (const apiRoot in resp.founds[i].fcPairs) {
                          for (const collection of resp.founds[i].fcPairs[apiRoot]) {
                            try {
                              const manifestResp = await this.queryService.queryStixManifests(
                                "?match[id]=" + resp.founds[i].object.id,
                                apiRoot,
                                collection,
                                this.destroyed.signal,
                              );

                              try {
                                if (manifestResp["objects"]) {
                                  for (let j = 0; j < manifestResp["objects"].length; j++) {
                                    let localDate = new Date(manifestResp["objects"][j].date_added);
                                    manifestResp["objects"][j].localDate = localDate
                                      .toString()
                                      .replace(/GMT.*/g, "");
                                    this.manifestsQueryResults.push(manifestResp["objects"][j]);
                                  }
                                } else {
                                  this.manifestsQueryError =
                                    "No objects were returned by the TAXII server. Check your parameters and try again";
                                }
                              } catch (caught) {
                                const e = toApiError(caught);
                                this.manifestsQueryError = `**Error Name: ${e.name} Error Message: ${e.message}**`;
                                return;
                              }

                              this.isLoadingStix = false;
                            } catch (err: any) {
                              console.error(
                                "Unable to get query results. Error code: %s, URL: %s ",
                                err.status,
                                err.url,
                              );
                              this.manifestsQueryError = `**Error Code: ${err.status}, URL: ${err.url}**`;
                              this.isLoadingStix = false;
                            }
                          }
                        }
                      } catch (caught) {
                        const e = toApiError(caught);
                        this.manifestsQueryError = `**Error Name: ${e.name} Error Message: ${e.message}**`;
                        this.isLoadingStix = false;
                        return;
                      }
                    }
                  } else {
                    this.objectsQueryResults.push(resp.founds[i].object);
                    this.publishedDict[resp.founds[i].object.id] = this.objectsCount;
                    this.objectsCount++;
                    try {
                      for (const apiRoot in resp.founds[i].fcPairs) {
                        for (const collection of resp.founds[i].fcPairs[apiRoot]) {
                          try {
                            const manifestResp = await this.queryService.queryStixManifests(
                              "?match[id]=" + resp.founds[i].object.id,
                              apiRoot,
                              collection,
                              this.destroyed.signal,
                            );

                            try {
                              if (manifestResp["objects"]) {
                                for (let j = 0; j < manifestResp["objects"].length; j++) {
                                  let localDate = new Date(manifestResp["objects"][j].date_added);
                                  manifestResp["objects"][j].localDate = localDate
                                    .toString()
                                    .replace(/GMT.*/g, "");
                                  this.manifestsQueryResults.push(manifestResp["objects"][j]);
                                }
                              } else {
                                this.manifestsQueryError =
                                  "No objects were returned by the TAXII server. Check your parameters and try again";
                              }
                            } catch (caught) {
                              const e = toApiError(caught);
                              this.manifestsQueryError = `**Error Name: ${e.name} Error Message ${e.message}**`;
                              return;
                            }

                            this.isLoadingStix = false;
                          } catch (err: any) {
                            console.error(
                              "Unable to get query results. Error code: %s, URL: %s ",
                              err.status,
                              err.url,
                            );
                            this.manifestsQueryError = `**Error Code: ${err.status}, URL: ${err.url}**`;
                            this.isLoadingStix = false;
                          }
                        }
                      }
                    } catch (caught) {
                      const e = toApiError(caught);
                      this.manifestsQueryError = `**Error Name: ${e.name} Error Message: ${e.message}**`;
                      this.isLoadingStix = false;
                      return;
                    }
                  }
                }
              } else {
                for (let i = 0; i < resp.founds.length; i++) {
                  this.objectsQueryResults.push(resp.founds[i].object);
                  this.publishedDict[resp.founds[i].object.id] = this.objectsCount;
                  this.objectsCount++;

                  try {
                    for (const apiRoot in resp.founds[i].fcPairs) {
                      for (const collection of resp.founds[i].fcPairs[apiRoot]) {
                        try {
                          const manifestResp = await this.queryService.queryStixManifests(
                            "?match[id]=" + resp.founds[i].object.id,
                            apiRoot,
                            collection,
                            this.destroyed.signal,
                          );

                          this.objectReturnedCount++;

                          try {
                            if (manifestResp["objects"]) {
                              for (let j = 0; j < manifestResp["objects"].length; j++) {
                                let localDate = new Date(manifestResp["objects"][j].date_added);
                                manifestResp["objects"][j].localDate = localDate
                                  .toString()
                                  .replace(/GMT.*/g, "");
                                this.manifestsQueryResults.push(manifestResp["objects"][j]);
                              }
                            } else {
                              this.manifestsQueryError =
                                "No objects were returned by the TAXII server. Check your parameters and try again";
                            }
                          } catch (caught) {
                            const e = toApiError(caught);
                            this.manifestsQueryError = `**Error Name: ${e.name} Error Messages: ${e.message}**`;
                            return;
                          }

                          if (this.objectReturnedCount === this.objectsCount) {
                            this.isLoadingStix = false;
                            this.isLoadingStixNext = false;
                            this.loadingExport = false;
                            this.disableExport = false;
                            const data = {
                              type: "loading-objects-complete",
                            };
                            this.stixService.sendData(data);
                          }
                        } catch (err: any) {
                          console.error(
                            "Unable to get query results. Error code: %s, URL: %s ",
                            err.status,
                            err.url,
                          );
                          this.manifestsQueryError = `**Error code: ${err.status}, URL: ${err.url}**`;
                          this.isLoadingStix = false;
                        }
                      }
                    }
                  } catch (caught) {
                    const e = toApiError(caught);
                    this.manifestsQueryError = `**Error Name: ${e.name} Error Message: ${e.message}**`;
                    this.isLoadingStix = false;
                    return;
                  }
                }
              }
              if (
                resp["total"] &&
                this.globalSearchPage * Number(this.queryParams.limit) < resp["total"]
              ) {
                this.queryParams.more = true;
              } else {
                this.queryParams.more = false;
              }
            } else {
              this.objectsQueryError =
                "No objects were returned by the TAXII server. Check your parameters and try again";
            }
          } catch (caught) {
            const e = toApiError(caught);
            this.objectsQueryError = `**Error Name: ${e.name}, Error Message: ${e.message}**`;
            return;
          }

          this.isLoadingStix = false;
        } catch (err: any) {
          this.isLoadingStix = false;
          let status = err.status;
          if (!status) {
            status = err.http_status;
          }
          let errMessage = `Error code [${err.status}]: ${this.stixService.generateHTTPError(err.status)}`;
          if (
            err.error.title &&
            err.error.description &&
            err.error.description.length > 0 &&
            err.error.title.length > 0
          ) {
            errMessage = err.error.title + " - " + err.error.description;
          }
          const errCode = err.status == "0" ? "CORS/Firewall" : err.status;
          console.error("Unable to get query results. Error code: %s, URL: %s ", errCode, err.url);
          this.objectsQueryError = errMessage;
        }
      }
    } catch (caught) {
      const e = toApiError(caught);
      this.objectsQueryError = `**Error Name: ${e.name}  Error Message: ${e.message}**`;
      this.isLoadingStix = false;

      this.announcementService.show("Error querying", this.objectsQueryError, "error", false);
      return;
    }
  }

  /**
   * Get the manifest entry of an object in the results, which holds its published time
   * @param obj object from the results table
   * @returns the manifest entry, or undefined if none was loaded for the object
   */
  protected getPublished(obj: Pick<StixObject, "id">): ManifestEntry | undefined {
    let ogI = this.publishedDict[obj.id];
    return this.manifestsQueryResults[ogI];
  }

  /**
   * Import the selected report or grouping, with the objects it references, into a bundle
   */
  protected importBundle() {
    const foundObject = this.objectsQueryResults.find((obj) => obj.id == this.selectedObjects[0]);

    if (foundObject) this.createBundle(foundObject);
  }

  /**
   * Check whether the Search button should be disabled
   * @returns true while a search is running, or when there is nothing selected to search
   */
  protected isQueryDisabled(): boolean {
    return this.isLoadingStix || !this.hasSearchTarget();
  }

  /**
   * Check whether the first selected object can be imported as a bundle
   * @returns true if it is a report or grouping, false otherwise or if nothing is selected
   */
  protected isReportOrGrouping() {
    const foundObject = this.objectsQueryResults.find((obj) => obj.id == this.selectedObjects[0]);

    if (!foundObject) return false;

    return foundObject.type == "report" || foundObject.type == "grouping";
  }

  /**
   * Check if an object type is selected
   * @param type name of the object type (e.g. 'attack-pattern')
   * @returns true if the type is selected
   */
  protected objectTypeIsSelected(type: string) {
    return this.selectedOptions.has(type);
  }

  /**
   * Switch the search to another API root. No collection is selected afterwards, so the user
   * has to pick one before searching, and the results of the previous root are cleared.
   * @param title title of the API root picked in the dropdown
   */
  protected onApiRootChange(title: string) {
    const root = this.taxiiService.readableRoots.find(
      (candidate: ConnectedRoot) => candidate.title === title,
    );
    if (!root) return;

    this.taxiiService.selectRoot(root);
    this.clearResults();
  }

  /**
   * Switch the search to another collection of the selected API root
   * @param value collection picked in the dropdown
   */
  protected onCollectionChange(value: TaxiiCollection) {
    this.taxiiService.selectCollection(value);
  }

  /**
   * Record whether revoked objects should be left out of the results
   * @param value change event of the omit revoked checkbox
   */
  protected onOmitRevokedChanged(value: Event) {
    const target = value.target as HTMLInputElement;
    this.isOmitRevoked = target.checked;
  }

  /**
   * Show the specific version field only when the version filter is set to "\<value>"
   * @param value "last", "first", "all", "\<value>"
   */
  protected onVersionChanged(value: "last" | "first" | "all" | "<value>") {
    if (value == "<value>") {
      this.isSpecificVersion = true;
    } else {
      this.isSpecificVersion = false;
    }
  }

  /**
   * Open a read-only JSON preview of an object
   * @param obj object from the results table
   * @param event click event of the row
   */
  protected openJson(obj: StixObject, event: Event) {
    event.stopPropagation();
    let modalRef;

    modalRef = this.modalService.open(PreviewComponent, { size: "xl" });

    modalRef.componentInstance.component = obj;
  }

  /**
   * Open an object's form in a new tab to revoke it. The object's `modified` time is set to now,
   * and custom objects open the custom object form.
   * @param stixObject object from the results table
   */
  protected async revokeObject(stixObject: QueryObject): Promise<void> {
    let tempI = stixObject.ogI;
    delete stixObject.ogI;

    let custom = this.stixService.isCustomObject(stixObject);

    // Set Modified with current time for revocation
    if (stixObject.modified) {
      stixObject.modified = new Date().toISOString();
    }

    this.stixService.objectFromClient = stixObject;
    await db.saveItemBeingEdited(stixObject);

    let url;
    if (!custom) {
      url = this.router.serializeUrl(
        this.router.createUrlTree(["/add-component/" + stixObject.type]),
      );
    } else {
      url = this.router.serializeUrl(this.router.createUrlTree(["/custom-object"]));
    }

    if (this.openNewWindow) {
      url = url + "?revocation=true";
      window.open(url, "_blank");
    } else {
      // Route using same tab, used for debugging
      this.router.navigate([url], { queryParams: { revocation: true } });
    }

    stixObject.ogI = tempI;
  }

  /**
   * Select all object types
   */
  protected selectAll() {
    this.selectedOptions = new Set(this.typeOptions);
  }

  /**
   * Deselect all object types
   */
  protected selectNone() {
    this.selectedOptions = new Set();
  }

  /**
   * Select an object type, or deselect it if it is already selected
   * @param type name of the object type (e.g. 'attack-pattern')
   */
  protected selectObjectType(type: string) {
    if (this.selectedOptions.has(type)) this.selectedOptions.delete(type);
    else this.selectedOptions.add(type);
  }

  /**
   * Show or hide the advanced filters. When they are shown and there are no filter rows yet,
   * one empty row is added.
   */
  protected async showFilters() {
    this.addFilters = !this.addFilters;
    if (this.addFilters && this.componentsReferences.length == 0) this.createFilterComponent();
  }

  /**
   * Sort the results table by a column. See `sort` in ../utils for how repeated clicks on a column
   * cycle its sort state.
   * @param col column key to sort by
   * @param table table being sorted; only "objects" is used on this page
   */
  protected sort(col: string, table: "objects" | "status") {
    if (this.objectsQueryResults.length === 0 && table === "objects") return;

    if (!this.sortKey) {
      this.sortKey = "";
      this.unsortedQueryResults = [];

      for (let obj of this.objectsQueryResults) {
        this.unsortedQueryResults.push(obj);
      }
    }

    const results = sortUtils(
      col,
      table,
      {
        sortKey: this.sortKey,
        unsortedQueryResults: this.unsortedQueryResults,
        manifestsQueryResults: this.manifestsQueryResults,
        objectsQueryResults: this.objectsQueryResults,
      },
      this.stixService,
    );

    this.sortKey = results.sortKey;
  }

  /**
   * Scroll to the top of the page
   */
  protected scrollUp() {
    this.scroller.scrollToPosition([0, 0]);
  }

  /**
   * Add or remove an object from the selection when its checkbox changes, then update the header
   * checkbox
   * @param id ID of the object
   * @param modified modified time of the object (not used)
   * @param checked new state of the object's checkbox
   */
  protected updateSelectedObjects(
    id: string,
    modified: string | undefined,
    checked: boolean | undefined,
  ) {
    if (checked === true) {
      this.selectedObjects.push(id);
    } else {
      for (let i = 0; i < this.selectedObjects.length; i++) {
        if (id === this.selectedObjects[i]) this.selectedObjects.splice(i, 1);
      }
    }
    this.isAllCheckBoxChecked();
  }

  // Private functions

  /**
   * Read the short name of the machine's local time zone (e.g. EDT) into `localTimezone`
   */
  private getTimeZone() {
    let date = new Date();
    let parts = new Intl.DateTimeFormat("en-US", {
      timeZoneName: "short",
    }).formatToParts(date);

    this.localTimezone = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
  }

  /**
   * Convert a three-letter month abbreviation to its number
   * @param month abbreviation such as "Jan"
   * @returns 1 to 12, or 0 if the abbreviation is not recognised
   */
  private getMonth(month: string) {
    switch (month) {
      case "Jan":
        return 1;
      case "Feb":
        return 2;
      case "Mar":
        return 3;
      case "Apr":
        return 4;
      case "May":
        return 5;
      case "Jun":
        return 6;
      case "Jul":
        return 7;
      case "Aug":
        return 8;
      case "Sep":
        return 9;
      case "Oct":
        return 10;
      case "Nov":
        return 11;
      case "Dec":
        return 12;
      default:
        return 0;
    }
  }

  /**
   * Format a timestamp for the CSV export, in local time
   * @param date timestamp string
   * @returns string in the format M/DD/YYYY HH:MM, or an empty string if no date is given
   */
  private reformatCsvDate(date: string | undefined) {
    if (date === undefined) return "";

    let tempString = this.reformatDate(date);
    tempString = tempString.substring(4);
    tempString = tempString.slice(0, -3);

    let month = this.getMonth(tempString.substring(0, 3));
    let day = tempString.substring(4, 6);
    let year = tempString.substring(7, 11);
    let time = tempString.slice(-5);

    tempString = `${month}/${day}/${year} ${time}`;

    return tempString;
  }

  /**
   * Format a timestamp in local time
   * @param date timestamp string
   * @returns string such as "Thu Oct 01 2026 16:26:09", or an empty string if no date is given
   */
  private reformatDate(date: string | undefined) {
    if (date === undefined) return "";

    let dateObj = new Date(date);
    let tempString = dateObj.toString().substring(0, 24);

    return tempString;
  }

  /**
   * Format a date as a TAXII-style timestamp, using the local clock's date and time fields
   * @param d date, or a string or number that `Date` can parse
   * @returns string in the format YYYY-MM-DDTHH:MM:SS.mmm000Z
   */
  private toISOLocal(d: string | number | Date): string {
    d = new Date(d);
    const z = (n: number) => ("0" + n).slice(-2);
    const zz = (n: number) => ("00" + n).slice(-3);

    return (
      d.getFullYear() +
      "-" +
      z(d.getMonth() + 1) +
      "-" +
      z(d.getDate()) +
      "T" +
      z(d.getHours()) +
      ":" +
      z(d.getMinutes()) +
      ":" +
      z(d.getSeconds()) +
      "." +
      zz(d.getMilliseconds()) +
      "000Z"
    );
  }

  /**
   * Fetch the manifest entries for the current collection query into `manifestsQueryResults`,
   * which `getPublished` reads the published time from. Failures are recorded in
   * `manifestsQueryError`.
   * @returns `"error"` if the entries could not be loaded; callers do not use the value otherwise
   */
  private async getPublishedDate() {
    try {
      const manifestResp = await this.queryService.queryStixManifests(
        this.queryString,
        null,
        null,
        this.destroyed.signal,
      );

      console.info("Manifest Resp:", manifestResp);
      try {
        if (manifestResp["objects"]) {
          for (let j = 0; j < manifestResp["objects"].length; j++) {
            let localDate = new Date(manifestResp["objects"][j].date_added);
            manifestResp["objects"][j].localDate = localDate.toString().replace(/GMT.*/g, "");
            this.isLoadingStix = false;
            return this.manifestsQueryResults.push(manifestResp["objects"][j]);
          }
          this.isLoadingStix = false;
          return "succeeded";
        } else {
          this.manifestsQueryError =
            "No objects were returned by the TAXII server. Check your parameters and try again";
          this.isLoadingStix = false;
          return "error";
        }
      } catch (caught) {
        const err = toApiError(caught);
        this.manifestsQueryError = `**Error Name: ${err.name} Error Message: ${err.message}**`;
        this.isLoadingStix = false;
        return "error";
      }
    } catch (err: any) {
      console.error("Unable to get query results. Error code: %s, URL: %s ", err.status, err.url);
      this.manifestsQueryError = `**Error Code: ${err.status}, URL: ${err.url}**`;
      this.isLoadingStix = false;

      return "error";
    }
  }

  /**
   * Remove an advanced filter row. Called by the row itself through its `parentRef`.
   * @param key `unique_key` of the row to remove
   */
  private remove(key: number) {
    console.info("value of key received is: ", key);
    if (this.VCR.length < 1) return;

    let componentRef = this.componentsReferences.filter((x) => x.instance.unique_key == key)[0];

    componentRef.destroy();

    this.componentsReferences = this.componentsReferences.filter(
      (x) => x.instance.unique_key !== key,
    );
  }

  /**
   * Check whether there is something selected to search
   * @returns true for a global search, or when both an API root and a collection are selected
   */
  private hasSearchTarget(): boolean {
    if (this.globalSearch) return true;

    return !!this.taxiiService.selectedApiRoot && !!this.taxiiService.selectedCollectionTitle;
  }

  /**
   * Empty the results table and forget everything kept from the last search: its paging, the
   * rows set aside for export, and the row selection
   */
  private clearResults(): void {
    this.objectsQueryResults = [];
    this.unsortedQueryResults = [];
    this.manifestsQueryResults = [];
    this.exportObjects = [];
    this.selectedObjects = [];
    this.publishedDict = {};
    this.objectsCount = 0;
    this.sortKey = "";
    this.isAllCheckboxSelected = false;

    this.queryParams.more = false;
    this.queryParams.next = "";
    this.queryParams.date_added_last = "";
    this.nextAddedAfter = "";

    this.loadingExport = false;
    this.disableExport = true;
  }

  /**
   * Set the header checkbox to checked only when every result row is checked
   */
  private isAllCheckBoxChecked() {
    if (this.objectsQueryResults.length) {
      this.isAllCheckboxSelected = this.objectsQueryResults.every((p) => p.checked);
    } else {
      this.isAllCheckboxSelected = false;
    }
  }

  /**
   * Import a report or grouping and the objects it references into a bundle. Mark the objects as
   * new versions in local storage, show a progress toast until loading finishes, fetch each
   * object by ID, then hand the objects found to the editor.
   * @param obj the report or grouping to import
   */
  private async createBundle(obj: StixObject): Promise<void> {
    // Marks all objects as new_version_objects
    let new_version_objects = JSON.parse(localStorage.getItem("new_version_objects") ?? "null");
    if (!new_version_objects) new_version_objects = [];
    let previous_new_version_objects = [...new_version_objects];
    if (new_version_objects) {
      if (!new_version_objects.includes(obj.id)) {
        new_version_objects.push(obj.id);
      } else {
        previous_new_version_objects = previous_new_version_objects.filter(
          (element) => element !== obj.id,
        );
      }
      (obj.object_refs ?? []).forEach((ref) => {
        if (!new_version_objects.includes(ref)) new_version_objects.push(ref);
        else
          previous_new_version_objects = previous_new_version_objects.filter(
            (element) => element !== ref,
          );
      });
      localStorage.setItem("new_version_objects", JSON.stringify(new_version_objects));
      localStorage.setItem(
        "previous_new_version_objects",
        JSON.stringify(previous_new_version_objects),
      );
    }

    const index = this.announcementService.show(
      "Loading Objects from Report",
      "Please be patient. This process can take several minutes, depending on the number of objects and latency of the server used. You will be automatically redirected once this process is complete.",
      "warn",
      false,
      "",
      false,
      "",
      null,
      900000,
    );

    localStorage.setItem("creating-bundle-from-report", "true");
    localStorage.setItem("creating-bundle-from-report-name", obj.name ?? "");

    window.addEventListener(
      "storage",
      (event: StorageEvent) => {
        if (
          event.storageArea &&
          (event.storageArea["creating-bundle-from-report"] === "false" ||
            !event.storageArea["creating-bundle-from-report"])
        ) {
          window.removeAllListeners?.("storage");
          this.announcementService.toasts.splice(index, 1);
          this.announcementService.show(
            "Finished loading objects from Report",
            "Successfully imported objects from Report to Bundle",
            "success",
            false,
          );
        }
      },
      false,
    );

    // The report or grouping is fetched first, then its references from last to first.
    const ids = [obj.id, ...[...(obj.object_refs ?? [])].reverse()];
    this.loadObjectsInEditor(await this.getObjectsFromID(ids));
  }

  /**
   * Fetch objects from the selected collection by ID, one request at a time. An ID with no match
   * is skipped, and a failed request is logged and skipped.
   * @param ids IDs of the objects to fetch, in the order to fetch them
   * @returns the objects found, in the order they were fetched
   */
  private async getObjectsFromID(ids: string[]): Promise<QueryObject[]> {
    const objects: QueryObject[] = [];

    for (const id of ids) {
      try {
        const resp = await this.queryService.queryStix({
          query: `?match[id]=${id}`,
          globalSearchEnabled: false,
          global: null,
        });

        const object = resp.objects?.[0];
        if (object) objects.push(object);
      } catch (caught) {
        const err = toApiError(caught);
        console.error(
          "Unable to get object %s: %s. Error code: %s, URL: %s",
          id,
          err.message,
          err.status,
          err.url,
        );
      }
    }

    return objects;
  }

  /**
   * Hand objects to the editor to be loaded into a bundle: the guided editor in this tab when
   * guided mode is on, otherwise the bundle editor in a new tab. Does nothing but log an error
   * when there are no objects to load.
   * @param objects objects to load
   */
  private loadObjectsInEditor(objects: QueryObject[]): void {
    this.stixService.objectsToLoad.push(...objects);

    if (this.stixService.objectsToLoad.length === 0) {
      console.error("ERROR: No objects were able to be loaded");
      return;
    }

    this.stixService.hasObjectsToLoad = true;

    if (this.stixService.getGuided()) {
      this.router.navigate(["/guided"], { queryParams: { build_review: true } });
      return;
    }

    localStorage.setItem("objects-to-load", JSON.stringify(this.stixService.objectsToLoad));
    window.open(this.router.serializeUrl(this.router.createUrlTree(["/bundle"])), "_blank");

    this.stixService.hasObjectsToLoad = false;
    this.stixService.objectsToLoad = [];
  }
}
