import { HttpClient, HttpHeaders } from "@angular/common/http";
import { Component, DOCUMENT, Inject, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { faBell } from "@fortawesome/free-regular-svg-icons";
import {
  faAngleDoubleRight,
  faAngleDown,
  faAngleUp,
  faArrowLeft,
  faArrowRight,
  faCaretDown,
  faCaretUp,
  faCheck,
  faClock,
  faCloud,
  faDownload,
  faExternalLinkAlt,
  faFile,
  faSave,
  faStop,
} from "@fortawesome/free-solid-svg-icons";
import { AnnouncementService } from "../announcement-service/announcement-service.service";
import { EnvService } from "../env-service/env.service";
import { StixService } from "../stix-service.service";
import { SubmissionsService } from "../submissions-service/submissions.service";
import { toApiError, type TaxiiStatus } from "../types/api";
import {
  submissionCollectionId,
  submissionCollectionTitle,
  type Submission,
  type SubmissionHit,
} from "../types/submissions";

@Component({
  selector: "app-user-data",
  templateUrl: "./user-data.component.html",
  styleUrls: ["./user-data.component.css", "../dashboard/dashboard.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class UserDataComponent implements OnInit {
  protected faArrowRight = faArrowRight;
  protected faArrowLeft = faArrowLeft;
  protected faAngleUp = faAngleUp;
  protected faAngleDown = faAngleDown;
  protected faClock = faClock;
  protected faStop = faStop;
  protected faCheck = faCheck;
  protected faDownload = faDownload;
  protected faRight = faAngleDoubleRight;
  protected faFile = faFile;
  protected faCloud = faCloud;
  protected faBell = faBell;
  protected faSave = faSave;
  protected faCaretDown = faCaretDown;
  protected faCaretUp = faCaretUp;
  protected faExternalLink = faExternalLinkAlt;

  protected activeTab: string = "";
  protected sortKey: string = "";
  protected currentSelection: string = "";

  protected isLoading: boolean = false;
  protected expandSidebar: boolean = false;
  protected submissionExpanded: boolean = true;

  protected totalStatusPages: number = 1;
  protected currentStatusPage: number = 1;
  protected statusRowNumber: number = -1;

  protected statusQueryResults: Partial<TaxiiStatus> = {};
  protected statusTable: Submission[] = [];
  protected selectionOptions: string[] = [];

  private init: boolean = true;
  private initAuth: boolean = false;

  private unsortedResults: Submission[] = [];

  constructor(
    protected readonly submissions: SubmissionsService,
    private readonly stixService: StixService,
    private readonly httpClient: HttpClient,
    private readonly announcement: AnnouncementService,
    private readonly envService: EnvService,
    @Inject(DOCUMENT) private readonly document: Document,
  ) {}

  // Public Functions

  async ngOnInit(): Promise<void> {
    this.currentSelection = this.envService.getUsername();
    this.selectionOptions = [this.currentSelection];
    if (this.envService.getUserArr().length === 0) {
      await this.envService.waitUser();
    }

    const groupInfo = this.envService.getGroupInfo();
    for (let group in groupInfo) {
      for (let user of groupInfo?.[group] ?? []) {
        if (this.selectionOptions.includes(user.user)) continue;

        this.selectionOptions.push(user.user);
      }
    }

    for (let group in groupInfo) {
      this.selectionOptions.push(`${group} (group)`);
    }

    if (history.state.activeTab) {
      this.activeTab = history.state.activeTab;
    } else {
      this.setTab("submissions");
    }
  }

  // Protected Functions

  protected changeStatusShow(i: number): void {
    if (this.statusRowNumber === i) {
      this.statusRowNumber = -1;
      this.statusQueryResults = {};
    } else {
      this.statusRowNumber = i;
      this.statusQueryResults = this.statusTable[i].res;
    }
  }

  protected clickSubmission(event: Event): void {
    event.stopPropagation();

    if (!this.expandSidebar) {
      this.expandSidebar = true;
      this.submissionExpanded = true;
    } else {
      this.submissionExpanded = !this.submissionExpanded;
    }
  }

  protected enableSidebar(): void {
    this.expandSidebar = true;
  }

  protected disableSidebar(): void {
    this.expandSidebar = false;
  }

  protected downloadSubmission(obj: Submission): void {
    let data = obj;

    let file = new Blob([JSON.stringify(data)], { type: "text/plain" });
    let a = document.createElement("a"),
      url = URL.createObjectURL(file);
    a.href = url;
    a.download = obj.docName?.endsWith("json") ? obj.docName : "submission.json";
    a.click();
    a.remove();
  }

  protected getDate(
    dateString: string | number | Date | undefined,
    obj: Submission | null = null,
  ): string {
    if (!dateString && obj) dateString = obj.res.request_timestamp;

    const date = new Date(dateString ?? "");

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    const seconds = String(date.getSeconds()).padStart(2, "0");

    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  }

  protected getTaxiiServer(server: string): string {
    switch (server) {
      case `${this.envService.getConfigObj("taxiiServer", "url")}`:
        return "Default";
      case `${this.envService.getConfigObj("aisTaxiiServer", "url")}`:
        return "AIS";
      default:
        return server;
    }
  }

  protected async nextPage(direction: "left" | "right"): Promise<void> {
    switch (direction) {
      case "right":
        this.currentStatusPage++;
        break;
      case "left":
        this.currentStatusPage--;
        break;
    }
    this.getSubmissions();
  }

  protected async onUserChange(_event: Event): Promise<void> {
    this.statusRowNumber = -1;
    this.statusQueryResults = {};

    this.getSubmissions();
  }

  protected setTab(tab: string): void {
    if (this.activeTab === tab) return;
    this.activeTab = tab;

    if (this.initAuth === false) {
      this.initAuth = true;
    } else {
      this.envService.checkAuth("/my-profile");
    }

    switch (tab) {
      case "submissions":
        this.getSubmissions();
        break;
      case "bundles":
        this.getSavedBundles();
        break;
    }
  }

  protected sort(col: string, table: string): void {
    if (this.statusTable.length === 0 && table === "status") return;

    this.refreshBeforeSort(table);

    if (this.sortKey === "") {
      this.statusTable = this.sortResultsDes(col, this.statusTable, table);

      this.sortKey = `${col}-des`;
    } else {
      let keyArr = this.sortKey.split("-");
      if (col === keyArr[0] && keyArr[1] === "des") {
        this.statusTable = this.sortResultsAsc(col, this.statusTable, table);

        this.sortKey = `${col}-asc`;
      } else if (col === keyArr[0] && keyArr[1] === "asc") {
        this.statusTable = this.unsortedResults;

        this.sortKey = "";
      } else {
        this.statusTable = this.sortResultsDes(col, this.statusTable, table);

        this.sortKey = `${col}-des`;
      }
    }
  }

  // Private Functions

  private getObjRootCollection(obj: SubmissionHit): string {
    let result = `${obj._source.root}/`;

    let isCollectionFound = false;
    for (let root of this.stixService.apiRoots2) {
      if (obj._source.root === root.title) {
        for (let col of root.collections) {
          if (obj._source.collection && col.id === submissionCollectionId(obj._source.collection)) {
            result += `${col.title}`;
            isCollectionFound = true;
            break;
          }
        }
        break;
      }
    }

    if (this.stixService.apiRoots2.length === 0 || !isCollectionFound) {
      result += submissionCollectionTitle(obj._source.collection);
    }

    return result;
  }

  private async getPage(): Promise<void> {
    let page: any = await this.submissions.getPage(this.currentStatusPage, this.currentSelection);

    if (!page.hits) {
      let errorCode = page.status ? page.status : "0";
      let errorMessage = page.message
        ? page.message
        : `Cannot connect to IMX Server at: ${this.envService.imxServerUrl} Please create a support request using the link in the bottom right for further assistance.`;
      this.stixService.imxServerConnectionError = `Error code [${errorCode}]: ${errorMessage}`;
      this.isLoading = false;
      return;
    }
    this.stixService.imxServerConnectionError = "";

    let httpHeaders = new HttpHeaders()
      .set("Accept", "application/taxii+json;version=2.1")
      .set("Content-Type", "application/taxii+json;version=2.1")
      .set(
        "Authorization",
        `Basic ${btoa(this.stixService.taxiiServer.username + ":" + this.stixService.taxiiServer.password)}`,
      );

    this.totalStatusPages = Math.ceil(page.total.value / 10);
    for (let obj of page.hits) {
      obj._source.root_collection = this.getObjRootCollection(obj);

      try {
        await this.pollAndPushStatus(obj, httpHeaders);
      } catch (e) {
        console.debug(
          `**Error Name: ${toApiError(e).name} Error Message ${toApiError(e).message}**`,
        );
        this.statusTable.push(obj._source);
      }
    }
  }

  private async getSubmissions(): Promise<void> {
    this.isLoading = true;
    this.statusQueryResults = {};
    this.unsortedResults = [];
    this.statusTable = [];
    this.sortKey = "";
    try {
      await this.envService.checkAuth("/my-profile");
      await this.getPage();
      if (this.init && this.stixService.imxServerConnectionError !== "") this.activeTab = "bundles";
      this.init = false;
    } catch (error) {
      console.error(error);
    } finally {
      this.isLoading = false;
    }
  }

  private async getSavedBundles(): Promise<void> {
    this.isLoading = true;
    await this.envService.checkAuth("/my-profile");
    await this.stixService.getSavedBundles(1, "", undefined);
    this.isLoading = false;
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

    for (let server of this.envService.getConfig("disabledTaxiiServers")) {
      if (server.includes(splitUrl[index])) return true;
    }

    return false;
  }

  private async pollAndPushStatus(obj: SubmissionHit, httpHeaders: HttpHeaders): Promise<void> {
    let isDisabled = this.isTaxiiServerDisabled(obj._source.url);

    if (
      (!isDisabled &&
        obj._source.res.id !== "N/A" &&
        obj._source.res.status === "pending" &&
        (obj._source.taxiiServer === this.envService.getConfigObj("taxiiServer", "url") ||
          obj._source.taxiiServer === this.envService.getConfigObj("aisTaxiiServer", "url") ||
          obj._source.taxiiServer === this.stixService.taxiiServer.url)) ||
      (obj._source.taxiiServer === this.envService.getConfigObj("aisTaxiiServer", "url") &&
        obj._source.res.message &&
        (obj._source.res.message.includes("cyberservices@cisa.dhs.gov") ||
          obj._source.res.message.includes("Pending human review")))
    ) {
      this.httpClient.get<any>(obj._source.url, { headers: httpHeaders }).subscribe({
        next: (data) => {
          data["original_submission"] = obj._source.res.original_submission;
          obj._source.res = data;

          this.statusTable.push(obj._source);
          this.statusTable = this.sortResultsAsc("created_timestamp", this.statusTable, "status");
        },
        error: (err) => {
          console.error(err);

          console.debug(`**Error code: ${err.status}, URL: ${err.url}**`);
          this.statusTable.push(obj._source);
        },
      });
    } else {
      if (obj._source.res.status === "pending" && !isDisabled) {
        this.announcement.show(
          "Cannot Poll Custom Taxii Server",
          `Can only poll status of a Custom Taxii Server if currently connected. Try establishing a connection to the server with a red square and try again`,
          "warning",
          false,
        );
      }
      this.statusTable.push(obj._source);
    }
  }

  private refreshBeforeSort(table: string): void {
    this.statusRowNumber = -1;
    if (!this.sortKey) {
      this.sortKey = "";
      this.unsortedResults = [];

      if (table === "status") {
        for (let status of this.statusTable) {
          this.unsortedResults.push(status);
        }
      }
    }
  }

  private sortResultsDes(col: string, tableArray: Submission[], table: string): any {
    return table === "status" ? this.sortedSubmissions(tableArray, col, 1) : this.statusTable;
  }

  private sortResultsAsc(col: string, tableArray: Submission[], table: string): any {
    return table === "status" ? this.sortedSubmissions(tableArray, col, -1) : this.statusTable;
  }

  private sortedSubmissions(rows: Submission[], column: string, direction: number): Submission[] {
    const value = (row: Submission): string => {
      switch (column) {
        case "status":
          return row.res.status;
        case "document":
          return row.docName;
        case "taxii":
          return row.taxiiServer;
        case "user":
          return row.user ?? "";
        case "root_collection":
          return row.root_collection ?? "";
        case "created_timestamp":
          return row["@created_timestamp"] ?? "";
        case "updated_timestamp":
          return row["@updated_timestamp"] ?? "";
        default:
          return "";
      }
    };
    return rows.sort(
      (a, b) => direction * value(a).localeCompare(value(b), undefined, { sensitivity: "base" }),
    );
  }
}
