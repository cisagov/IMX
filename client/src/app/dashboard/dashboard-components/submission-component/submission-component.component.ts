import {
  Component,
  EventEmitter,
  Input,
  Output,
  SimpleChanges,
  ChangeDetectionStrategy,
} from "@angular/core";
import {
  faAngleDown,
  faAngleUp,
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
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { EnvService } from "@app/env-service/env.service";
import { SubmissionsService } from "@app/submissions-service/submissions.service";
import { TaxiiService } from "@app/taxii-service/taxii.service";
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
  @Input() selectionOptions: string[] = [];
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
  protected faAngleDown = faAngleDown;
  protected faAngleUp = faAngleUp;

  protected readonly columns = [
    { key: "user", label: "User ID", nowrap: false },
    { key: "document", label: "Doc Name", nowrap: false },
    { key: "status", label: "Status", nowrap: true },
    { key: "created_timestamp", label: "Submission Date", nowrap: true },
    { key: "taxii", label: "TAXII Server", nowrap: true },
    { key: "root_collection", label: "Root/Collection", nowrap: false },
    { key: "updated_timestamp", label: "Last Update", nowrap: true },
  ];

  protected totalStatusPages: number = 1;
  protected currentStatusPage: number = 1;

  protected statusTable: any[] = [];
  protected filteredStatusTable: any[] = [];
  protected pagesArr: any[] = [];

  protected searchText: string = "";
  protected isSearching: boolean = false;

  protected sortKey: string = "";

  // Private Variables

  private searchDebounceTimer: any = null;

  private unsortedResults: any[] = [];

  constructor(
    private readonly envService: EnvService,
    private readonly submissions: SubmissionsService,
    private readonly taxiiService: TaxiiService,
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
      this.setFilteredStatusTable(this.statusTable);
    } else {
      this.setFilteredStatusTable(this.statusTable);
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

  protected async onUserChange(): Promise<void> {
    await this.envService.checkAuth("/my-profile");
    this.currentStatusPage = 1;
    this.getSubmissions();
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

  protected sort(col: string): void {
    if (this.filteredStatusTable.length === 0) return;

    if (this.sortKey === "") this.unsortedResults = [...this.filteredStatusTable];

    const [key, direction] = this.sortKey.split("-");
    if (key === col && direction === "des") {
      this.filteredStatusTable = this.sortedRows(col, -1);
      this.sortKey = `${col}-asc`;
    } else if (key === col && direction === "asc") {
      this.filteredStatusTable = this.unsortedResults;
      this.sortKey = "";
    } else {
      this.filteredStatusTable = this.sortedRows(col, 1);
      this.sortKey = `${col}-des`;
    }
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
      console.error(`Error code [${errorCode}]: ${errorMessage}`);
      this.submissionLoading = false;
      this.loadingChange.emit(this.submissionLoading);
      return;
    }

    this.totalStatusPages = Math.ceil(page.total.value / 10);
    this.pagesArr = this.createArray(this.totalStatusPages);

    const roots = this.taxiiService.roots ?? {};

    let resTable: Submission[] = [];
    const polls: Promise<void>[] = [];
    for (let i = 0; i < page.hits.length; i++) {
      let obj = page.hits[i];

      obj._source.root_collection = `${obj._source.root}/`;
      let isCollectionFound = false;
      for (let rootKey in roots) {
        const root = roots[rootKey];
        if (obj._source.root === root.title) {
          for (let key in root.collections) {
            const col = root.collections[key];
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

      if (Object.keys(roots).length === 0 || !isCollectionFound) {
        obj._source.root_collection +=
          obj._source.collectionTitle ?? submissionCollectionTitle(obj._source.collection);
      }

      resTable.push(obj._source);

      if (obj._source.res.id !== "N/A" && obj._source.res.status === "pending") {
        polls.push(this.refreshStatus(obj._source));
      } else if (obj._source.res.status === "pending") {
        this.announcement.show(
          "Cannot Poll Taxii Server",
          `Cannot poll for Status ID at: ${obj._source.url}`,
          "warning",
          false,
        );
      }
    }

    await Promise.all(polls);

    this.statusTable = [...resTable];
    this.setFilteredStatusTable(this.statusTable);
  }

  // Status URL: <root URL>status/<status ID>/
  private getRootUrlFromStatus(statusUrl: string): string {
    return statusUrl.slice(0, statusUrl.lastIndexOf("status/"));
  }

  private getStatusIdFromUrl(statusUrl: string): string {
    const splitStr: string[] = statusUrl.split("/");

    let res: string = splitStr[splitStr.length - 1];
    if (res === "") res = splitStr[splitStr.length - 2];

    return res;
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
      temp["updatedDate"] = this.getDate(temp["@updated_timestamp"], temp);
      temp["currTaxiiServer"] = this.getTaxiiServer(temp);

      copy.push(temp);
    }

    return copy;
  }

  private async refreshStatus(submission: Submission): Promise<void> {
    try {
      const status = await this.taxiiService.status(
        this.getStatusIdFromUrl(submission.url),
        this.getRootUrlFromStatus(submission.url),
        true,
      );

      status["original_submission"] = submission.res.original_submission;
      submission.res = status;
    } catch (err) {
      console.error(err);
    }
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

        this.setFilteredStatusTable(processed);
        this.isSearching = true;
      }
    } catch (err) {
      console.error("Search submissions error:", err);
    }

    this.submissionLoading = false;
    this.loadingChange.emit(this.submissionLoading);
  }

  private setFilteredStatusTable(table: any[]): void {
    this.filteredStatusTable = this.initFilteredStatusTable(table);
    this.sortKey = "";
    this.unsortedResults = [];
  }

  private sortedRows(col: string, direction: number): any[] {
    const value = (row: any): string => {
      switch (col) {
        case "user":
          return row.user ?? "";
        case "document":
          return row.docName ?? "";
        case "status":
          return row.res?.status ?? "";
        case "created_timestamp":
          return row["@created_timestamp"] ?? "";
        case "taxii":
          return row.currTaxiiServer ?? "";
        case "root_collection":
          return row.root_collection ?? "";
        case "updated_timestamp":
          return row["@updated_timestamp"] ?? "";
        default:
          return "";
      }
    };

    return [...this.filteredStatusTable].sort(
      (a, b) => direction * value(a).localeCompare(value(b), undefined, { sensitivity: "base" }),
    );
  }
}
