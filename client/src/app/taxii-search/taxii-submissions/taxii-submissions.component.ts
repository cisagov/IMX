import { HttpHeaders } from "@angular/common/http";
import {
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  ChangeDetectionStrategy,
} from "@angular/core";
import {
  faAngleDown,
  faAngleUp,
  faArrowLeft,
  faCheck,
  faClock,
  faSearch,
  faStop,
  faUndo,
} from "@fortawesome/free-solid-svg-icons";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { EnvService } from "@app/env-service/env.service";
import { StixService } from "@app/stix-service.service";
import { SubmissionsService } from "@app/submissions-service/submissions.service";
import { SubmissionInfoComponent } from "./submission-info/submission-info.component";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { sort } from "../utils";
import { TaxiiCollection, toApiError } from "../../types/api";
import { TaxiiRootDetails, TaxiiSubmission, TaxiiStatusDetails } from "../types";
import { AuthService } from "@app/auth/auth.service";

@Component({
  selector: "app-taxii-submissions",
  standalone: false,
  templateUrl: "./taxii-submissions.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ["./taxii-submissions.component.css", "../taxii-search.component.css"],
})
export class TaxiiSubmissionsComponent implements OnInit {
  @Input() selectedColl: TaxiiCollection | null = null;
  @Input() selectedRoot = "";
  @Input() roots: TaxiiRootDetails[] = [];
  @Input() collections: Record<string, TaxiiCollection[]> = {};
  @Input() statusPage = false;
  @Output() selectCollection: EventEmitter<any>;
  @Output() selectStatus: EventEmitter<boolean>;

  protected isLoading = false;
  protected isSearching = false;

  protected currentSelection = "";
  protected selectionOptions: string[] = [];

  protected statusTable: any[] = [];
  protected currentStatusPage = 1;
  protected totalStatusPages = 0;

  protected statusId = "";

  protected sortKey: string = "";
  private unsortedQueryResults: any[] = [];

  private httpHeaders = new HttpHeaders();
  private taxiiServer: string = "";

  protected faArrowLeft = faArrowLeft;
  protected faCheck = faCheck;
  protected faStop = faStop;
  protected faClock = faClock;
  protected faAngleDown = faAngleDown;
  protected faAngleUp = faAngleUp;
  protected faSearch = faSearch;
  protected faUndo = faUndo;

  constructor(
    private readonly announcementService: AnnouncementService,
    private readonly authService: AuthService,
    private readonly envService: EnvService,
    private readonly modalService: NgbModal,
    private readonly stixService: StixService,
    private readonly submissions: SubmissionsService,
  ) {
    this.selectCollection = new EventEmitter();
    this.selectStatus = new EventEmitter();
  }

  async ngOnInit(): Promise<void> {
    this.statusTable = [];
    this.currentStatusPage = 1;
    this.isLoading = false;

    await this.getUsers();
    this.setStatusTable();

    this.httpHeaders = new HttpHeaders();
    // this.taxiiServer = `${this.envService.env.taxiiServer.url}taxii/${this.envService.env.taxiiServer.apiVersion}/`;
  }

  back() {
    this.selectCollection.emit(null);
    this.selectStatus.emit(false);
  }

  async setStatusTable() {
    this.statusTable = [];
    this.isLoading = true;
    let page: any = await this.submissions.getPage(this.currentStatusPage, this.currentSelection);
    if (page.status === 0) {
      this.isLoading = false;
      return;
    }

    this.totalStatusPages = Math.ceil(page.total.value / 2);
    for (let obj of page.hits) {
      obj._source.root_collection = `${obj._source.root}/`;
      let isCollectionFound = false;
      for (let root of this.stixService.apiRoots2) {
        if (obj._source.root === root.title) {
          for (let col of root.collections) {
            if (obj?._source?.collection && col.id === obj._source.collection.id) {
              obj._source.root_collection += `${col.title}`;
              isCollectionFound = true;
              break;
            }
          }
          break;
        }
      }

      if (this.stixService.apiRoots2.length === 0 || !isCollectionFound) {
        if (obj?._source?.collection?.title)
          obj._source.root_collection += obj._source.collection.title;
      }

      let httpHeaders = new HttpHeaders()
        .set("Accept", "application/taxii+json;version=2.1")
        .set("Content-Type", "application/taxii+json;version=2.1")
        .set(
          "Authorization",
          `Basic ${btoa(this.stixService.taxiiServer.username + ":" + this.stixService.taxiiServer.password)}`,
        );

      try {
        if (obj._source.taxiiServer === this.stixService.taxiiServer.url) {
          if (obj._source.res.id !== "N/A" && obj._source.res.status === "pending") {
            this.stixService.getCert(httpHeaders, (header: HttpHeaders) => {
              this.stixService.taxiiHttpReq("get", obj._source.url, { headers: header }).subscribe(
                (data: any) => {
                  obj._source.res = data;
                  this.statusTable.push(obj._source);

                  // this.submissions.updateSubmission(obj);
                },
                (err) => {
                  console.error(err);

                  console.debug(`**Error code: ${err.status}, URL: ${err.url}**`);
                  this.statusTable.push(obj._source);
                },
              );
            });
          } else {
            this.statusTable.push(obj._source);
          }
        }
      } catch (caught) {
        const e = toApiError(caught);
        console.debug(`**Error Name: ${e.name} Error Message ${e.message}**`);
        this.statusTable.push(obj._source);
      }
    }
    this.isLoading = false;
  }

  async nextPage(direction: "left" | "right") {
    switch (direction) {
      case "right":
        this.currentStatusPage++;
        break;
      case "left":
        this.currentStatusPage--;
        break;
    }

    await this.setStatusTable();
  }

  openSubmission(submission: TaxiiSubmission | TaxiiStatusDetails, search = false) {
    let modalRef = this.modalService.open(SubmissionInfoComponent, { size: "xl" });
    modalRef.componentInstance.submission = submission;
    modalRef.componentInstance.search = search;
  }

  async getStatus(): Promise<void> {
    await this.envService.checkAuth("/query-stix");

    if (!this.statusId) {
      return;
    }
    this.isSearching = true;

    try {
      this.stixService
        .taxiiHttpReq(
          "get",
          this.taxiiServer +
            this.envService.getConfig("customConfiguration")?.sandbox?.apiRoot +
            "/status/" +
            this.statusId +
            "/",
          {
            headers: this.httpHeaders,
          },
        )
        .subscribe(
          (data: any) => {
            this.openSubmission(data, true);
            this.isSearching = false;
          },
          (err) => {
            this.announcementService.show(
              "Failed to retrieve status",
              `Failed to retrieve status for ${this.statusId}. Error: ${err}`,
              "error",
              false,
            );
            this.isSearching = false;
            return;
          },
        );
    } catch (caught) {
      const e = toApiError(caught);
      this.announcementService.show(
        "Failed to retrieve status",
        `Failed to retrieve status for ${this.statusId}. Error: ${e.message}`,
        "error",
        false,
      );
      this.isSearching = false;
      return;
    }
  }

  async getUsers() {
    this.currentSelection = this.envService.getUsername();
    this.selectionOptions = [this.currentSelection];

    if (this.envService.getUsername === undefined) {
      await this.envService.waitUser();
    }

    const groups = this.envService.getGroupInfo();
    for (let group in groups) {
      for (let user of groups[group]) {
        if (this.selectionOptions.includes(user.user)) continue;

        this.selectionOptions.push(user.user);
      }
    }

    for (let group in groups) {
      this.selectionOptions.push(`${group} (group)`);
    }

    const ignoreRole = [
      "offline_access",
      "imx-user",
      "imx-relay",
      "imx-admin",
      "uma_authorization",
      "default-roles-tie",
    ];

    this.envService.getUserRoles().forEach((role) => {
      if (ignoreRole.includes(role)) return;

      const newRole = `${role} (group)`;
      if (!this.selectionOptions.includes(newRole)) this.selectionOptions.push(newRole);
    });
  }

  clear(): void {
    this.unsortedQueryResults = [];
    this.statusId = "";
  }

  sort(col: string, table: "objects" | "status") {
    if (this.statusTable.length === 0 && table === "status") return;

    if (!this.sortKey) {
      this.sortKey = "";
      this.unsortedQueryResults = [];
      for (let status of this.statusTable) {
        this.unsortedQueryResults.push(status);
      }
    }

    const results = sort(
      col,
      table,
      {
        sortKey: this.sortKey,
        statusTable: this.statusTable,
        unsortedQueryResults: this.unsortedQueryResults,
      },
      this.stixService,
    );

    this.sortKey = results.sortKey;
  }
}
