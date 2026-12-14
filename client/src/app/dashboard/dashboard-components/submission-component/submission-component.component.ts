import { HttpClient, HttpHeaders } from "@angular/common/http";
import {
  Component,
  EventEmitter,
  Input,
  Output,
  SimpleChanges,
  ChangeDetectionStrategy,
} from "@angular/core";
import {
  faArrowRight,
  faCheck,
  faCircle,
  faClock,
  faCloudUploadAlt,
  faDownload,
  faGlasses,
  faPlus,
  faSearch,
  faStop,
  faTimes,
  faUndo,
} from "@fortawesome/free-solid-svg-icons";
import { lastValueFrom } from "rxjs";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { EnvService } from "@app/env-service/env.service";
import { StixService } from "@app/stix-service.service";
import { SubmissionsService } from "@app/submissions-service/submissions.service";
import { toApiError, type TaxiiStatus } from "../../../types/api";
import {
  submissionCollectionId,
  submissionCollectionTitle,
  type Submission,
  type SubmissionHit,
} from "../../../types/submissions";

@Component({
  selector: "app-submission-component",
  templateUrl: "./submission-component.component.html",
  styleUrls: [
    "./submission-component.component.css",
    "../../dashboard.component.css",
    "../../../app.component.css",
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class SubmissionComponentComponent {
  @Input() currentSelection = "";
  @Input() submissionLoading = false;
  @Output() loadingChange = new EventEmitter<boolean>();

  // Protected Variables
  protected faUndo = faUndo;
  protected faPlus = faPlus;
  protected faArrowRight = faArrowRight;
  protected faCircle = faCircle;
  protected faGlasses = faGlasses;
  protected faCloudUploadAlt = faCloudUploadAlt;
  protected faClock = faClock;
  protected faStop = faStop;
  protected faCheck = faCheck;
  protected faDownload = faDownload;
  protected faSearch = faSearch;
  protected faTimes = faTimes;

  protected totalStatusPages: number = 1;
  protected currentStatusPage: number = 1;

  protected selectionOptions: string[] = [];

  protected statusTable: any[] = [];
  protected filteredStatusTable: any[] = [];
  protected pagesArr: any[] = [];

  protected searchText: string = "";
  protected isSearching: boolean = false;

  // Private Variables

  private searchDebounceTimer: any = null;

  constructor(
    private readonly stixService: StixService,
    private readonly envService: EnvService,
    private readonly submissions: SubmissionsService,
    private readonly httpClient: HttpClient,
    private readonly announcement: AnnouncementService,
  ) {}

  // Public Functions

  public async getSubmissions(): Promise<void> {
    if (this.submissionLoading) return;
    if (!this.currentSelection) {
      this.currentSelection = this.envService.getUsername();
    }

    this.submissionLoading = true;
    this.loadingChange.emit(this.submissionLoading);

    await this.getPage();
    this.submissionLoading = false;
    this.loadingChange.emit(this.submissionLoading);
  }

  public async ngOnChanges(changes: SimpleChanges): Promise<void> {
    if (changes["currentSelection"]) {
      this.currentStatusPage = 1;
      this.getSubmissions();
    }
  }

  public async ngOnInit(): Promise<void> {
    await this.getSubmissions();
  }

  // Protected Functions

  protected clearSearch(): void {
    this.searchText = "";
    if (this.isSearching) {
      this.isSearching = false;
      this.filteredStatusTable = this.initFilteredStatusTable(this.statusTable);
    } else {
      this.filteredStatusTable = this.initFilteredStatusTable(this.statusTable);
    }
  }

  protected downloadSubmission(obj: any): void {
    if (this.submissionLoading) return;

    let data = obj;

    let file = new Blob([JSON.stringify(data)], { type: "text/plain" });
    let a = document.createElement("a"),
      url = URL.createObjectURL(file);
    a.href = url;
    a.download = obj.docName && obj.docName.endsWith("json") ? obj.docName : "submission.json";
    a.click();
    a.remove();
  }

  protected async nextPage(direction: string): Promise<void> {
    if (this.submissionLoading) return;

    switch (direction) {
      case "right":
        if (this.currentStatusPage === this.totalStatusPages) return;
        this.currentStatusPage++;
        break;
      case "left":
        if (this.currentStatusPage === 1) return;

        this.currentStatusPage--;
        break;
    }

    this.getSubmissions();
  }

  protected onSubmissionSearchInput(): void {
    if (this.searchDebounceTimer) {
      clearTimeout(this.searchDebounceTimer);
    }

    if (!this.searchText.trim()) {
      this.clearSearch();
      return;
    }

    this.searchDebounceTimer = setTimeout(() => {
      this.searchSubmissions();
    }, 300);
  }

  protected previewSubmission(obj: any): void {
    if (this.submissionLoading) return;

    let data = obj;

    let file = new Blob([JSON.stringify(data)], { type: "text/plain" });
    let _a = document.createElement("a"),
      url = URL.createObjectURL(file);
    const newTab = window.open(url);
    newTab?.document.write("<pre>", JSON.stringify(data, null, 2), "</pre>");
    newTab?.document.close();
  }

  protected async selectPage(pageNum: number): Promise<void> {
    if (this.submissionLoading) return;

    if (this.currentStatusPage === pageNum) return;

    this.currentStatusPage = pageNum;

    this.getSubmissions();
  }

  // Private Functions

  private createArray(i: number): any[] {
    return Array.from({ length: i }, (_, i) => i);
  }

  private getDate(dateString: string, obj: any = null): string {
    if (!dateString && obj) dateString = obj.res.request_timestamp;

    const date = new Date(dateString);

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    const seconds = String(date.getSeconds()).padStart(2, "0");

    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  }

  private async getPage(): Promise<void> {
    let page: any;
    try {
      const res = await this.submissions.getPage(this.currentStatusPage, this.currentSelection);
      page = res?.data;
    } catch (err) {
      console.error(err);
      this.submissionLoading = false;
      return;
    }

    if (!page?.hits) {
      let errorCode = page?.status ? page.status : "0";
      let errorMessage = page?.message
        ? page.message
        : `Cannot connect to IMX Server at: ${this.envService.imxServerUrl} Please create a support request using the link in the bottom right for further assistance.`;
      this.stixService.imxServerConnectionError = `Error code [${errorCode}]: ${errorMessage}`;
      this.submissionLoading = false;
      this.loadingChange.emit(this.submissionLoading);
      return;
    }
    this.stixService.imxServerConnectionError = "";

    this.totalStatusPages = Math.ceil(page.total.value / 10);
    this.pagesArr = this.createArray(this.totalStatusPages);

    let resTable: Submission[] = [];
    for (let i = 0; i < page.hits.length; i++) {
      let obj = page.hits[i];

      obj._source.root_collection = `${obj._source.root}/`;
      let isCollectionFound = false;
      for (let root of this.stixService.apiRoots2) {
        if (obj._source.root === root.title) {
          for (let col of root.collections) {
            if (
              obj._source.collection &&
              col.id === submissionCollectionId(obj._source.collection)
            ) {
              obj._source.root_collection += `${col.title}`;
              isCollectionFound = true;
              break;
            }
          }
          break;
        }
      }

      if (this.stixService.apiRoots2.length === 0 || !isCollectionFound) {
        obj._source.root_collection +=
          obj._source.collectionTitle ?? submissionCollectionTitle(obj._source.collection);
      }

      let httpHeaders = new HttpHeaders()
        .set("Accept", "application/taxii+json;version=2.1")
        .set("Content-Type", "application/taxii+json;version=2.1")
        .set(
          "Authorization",
          `Basic ${btoa(this.stixService.taxiiServer.username + ":" + this.stixService.taxiiServer.password)}`,
        );

      try {
        let isDisabled = this.isTaxiiServerDisabled(obj._source.url);

        if (
          (!isDisabled &&
            obj._source.res.id !== "N/A" &&
            obj._source.res.status === "pending" &&
            (obj._source.taxiiServer === this.envService.getConfigObj("taxiiServer", "url") ||
              obj._source.taxiiServer === this.envService.getConfigObj("aisTaxiiProxy", "url") ||
              obj._source.taxiiServer === this.stixService.taxiiServer.url)) ||
          (obj._source.taxiiServer === this.envService.getConfigObj("aisTaxiiProxy", "url") &&
            obj.source.res.message &&
            (obj._source.res.message.includes("cyberservices@cisa.dhs.gov") ||
              obj._source.res.message.includes("Pending human review")))
        ) {
          try {
            const data = await lastValueFrom(
              this.httpClient.get<TaxiiStatus>(obj._source.url, { headers: httpHeaders }),
            );

            data["original_submission"] = obj._source.res.original_submission;
            obj._source.res = data;
            resTable.push(obj._source);
            resTable = this.sortResultsAsc("created_timestamp", resTable);
          } catch (err) {
            console.debug(`**Error code: ${toApiError(err).status}, URL: ${toApiError(err).url}**`);
            resTable.push(obj._source);
          }
        } else {
          if (!isDisabled && obj._source.res.status === "pending") {
            this.announcement.show(
              "Cannot Poll Custom Taxii Server",
              `Can only poll status of a Custom Taxii Server if currently connected. Try establishing a connection to the server with a red square and try again`,
              "error",
              false,
            );
          }
          resTable.push(obj._source);
        }
      } catch (e) {
        console.debug(
          `**Error Name: ${toApiError(e).name} Error Message ${toApiError(e).message}**`,
        );
        resTable.push(obj._source);
      }
    }

    this.statusTable = [...resTable];
    this.filteredStatusTable = this.initFilteredStatusTable(this.statusTable);
  }

  private getTaxiiServer(submission: Record<string, any>): string {
    // Submissions record the configured TAXII server's name; older ones hold it in `type`.
    const name = submission["taxiiName"] || submission["type"];

    switch (name) {
      case "default":
        return "Default";
      case "ais":
        return "AIS";
      default:
        return name || submission["taxiiServer"];
    }
  }

  private initFilteredStatusTable(table: any[]): any[] {
    let copy = [];
    for (let status of table) {
      let temp: Record<string, any> = {};
      for (let field in status) {
        temp[field] = status[field];
      }
      temp["createdDate"] = this.getDate(temp["@created_timestamp"], temp);
      temp["updatedDate"] = this.getDate(temp["@update_timestamp"], temp);
      temp["currTaxiiServer"] = this.getTaxiiServer(temp);

      copy.push(temp);
    }

    return copy;
  }

  private isTaxiiServerDisabled(url: string): boolean {
    let splitUrl = url.split("/");
    let index = 0;

    for (let i = 0; i < splitUrl.length; i++) {
      if (splitUrl[i] === "taxii") {
        index = i - 1;
        break;
      }
    }

    for (let server of this.envService.getConfig("disabledTaxiiServer")) {
      if (server.includes(splitUrl[index])) return true;
    }

    return false;
  }

  private isValidDate(date: unknown): boolean {
    return date instanceof Date && !isNaN(date.getTime());
  }

  private async searchSubmissions(): Promise<any> {
    if (this.submissionLoading) return;

    const query = {
      wildcard: {
        "docName.keyword": {
          value: `*${this.searchText}*`,
          case_insensitive: true,
        },
      },
    };

    this.submissionLoading = true;
    this.loadingChange.emit(this.submissionLoading);

    try {
      const result = await this.submissions.searchSubmissions(query);

      if (result?.data?.hits) {
        const hits = result.data.hits;
        const processed = hits.map((hit: SubmissionHit) => {
          const src = hit._source;

          src.root_collection = `${src.root}/`;
          src.root_collection += src.collectionTitle ?? submissionCollectionTitle(src.collection);

          return src;
        });

        this.filteredStatusTable = this.initFilteredStatusTable(processed);
        this.isSearching = true;
      }
    } catch (err) {
      console.error("Search submissions error:", err);
    }

    this.submissionLoading = false;
    this.loadingChange.emit(this.submissionLoading);
  }

  private sortDate(a: any, b: any, type: string): number {
    a = new Date(a);
    b = new Date(b);

    if (type === "asc") {
      if (!this.isValidDate(a) && !this.isValidDate(b)) return 0;
      else if (!this.isValidDate(a)) return 1;
      else if (!this.isValidDate(b)) return -1;
      else return a < b ? 1 : a > b ? -1 : 0;
    }
    if (type === "des") {
      if (!this.isValidDate(a) && !this.isValidDate(b)) return 0;
      else if (!this.isValidDate(a)) return 1;
      else if (!this.isValidDate(b)) return -1;
      else return a > b ? 1 : a < b ? -1 : 0;
    }

    return 0;
  }

  private sortResultsAsc(col: string, tableArray: any[]): any[] {
    switch (col) {
      case "status":
        return tableArray.sort((a, b) =>
          this.sortToLowercase(a.res[col]) < this.sortToLowercase(b.res[col])
            ? 1
            : this.sortToLowercase(a.res[col]) > this.sortToLowercase(b.res[col])
              ? -1
              : 0,
        );
      case "created_timestamp":
      case "updated_timestamp":
        return tableArray.sort((a, b) => this.sortDate(a[`@${col}`], b[`@${col}`], "asc"));
      case "created":
      case "modified":
      case "date_added":
      case "version":
        return tableArray.sort((a, b) => this.sortDate(a[col], b[col], "asc"));
      default:
        return tableArray.sort((a, b) =>
          this.sortToLowercase(a[col]) < this.sortToLowercase(b[col])
            ? 1
            : this.sortToLowercase(a[col]) > this.sortToLowercase(b[col])
              ? -1
              : 0,
        );
    }
  }

  private sortToLowercase(item: string): string {
    if (typeof item === "string") return item.toLowerCase();

    return item;
  }
}
