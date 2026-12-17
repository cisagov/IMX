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
import { toApiError } from "../../types/api";
import { SubmissionRow, TaxiiSubmission, TaxiiStatusDetails } from "../types";
import { TaxiiService } from "@app/taxii-service/taxii.service";

/** Submissions per page, as served by the IMX server's `/submissions/taxii` endpoint */
const PAGE_SIZE = 10;

/**
 * Submission status view of the search page. Lists past TAXII submissions with their publish
 * status and looks a submission up by its ID.
 */
@Component({
  selector: "app-taxii-submissions",
  standalone: false,
  templateUrl: "./taxii-submissions.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ["./taxii-submissions.component.css", "../taxii-search.component.css"],
})
export class TaxiiSubmissionsComponent implements OnInit {
  @Input() statusPage = false;
  @Output() selectStatus: EventEmitter<boolean>;

  protected isLoading = false;
  protected isSearching = false;

  protected currentSelection = "";
  protected selectionOptions: string[] = [];

  protected statusTable: SubmissionRow[] = [];
  protected currentStatusPage = 1;
  protected totalStatusPages = 0;

  protected statusId = "";

  protected sortKey: string = "";
  private unsortedQueryResults: SubmissionRow[] = [];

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
    private readonly envService: EnvService,
    private readonly modalService: NgbModal,
    private readonly stixService: StixService,
    private readonly taxiiService: TaxiiService,
    private readonly submissions: SubmissionsService,
  ) {
    this.selectStatus = new EventEmitter();
  }

  /**
   * Build the list of users and groups to show submissions for, then load the first page
   */
  public async ngOnInit(): Promise<void> {
    this.statusTable = [];
    this.currentStatusPage = 1;
    this.isLoading = false;

    await this.getUsers();
    this.setStatusTable();
    // this.taxiiServer = `${this.envService.env.taxiiServer.url}taxii/${this.envService.env.taxiiServer.apiVersion}/`;
  }

  /**
   * Return to the info view, clearing the selected API root and collection
   */
  protected back() {
    this.taxiiService.resetSelections();
    this.selectStatus.emit(false);
  }

  /**
   * Load the current page of submissions into the table. Each row is labelled with its API root
   * and collection, a submission that is still pending is refreshed from the server first, and
   * only submissions made to the selected TAXII server are listed.
   */
  protected async setStatusTable() {
    this.statusTable = [];
    this.isLoading = true;

    let page: any;

    try {
      const res = await this.submissions.getPage(this.currentStatusPage, this.currentSelection);
      page = res?.data;
    } catch (err) {
      console.error(err);
      this.isLoading = false;
      return;
    }

    if (!page?.hits) {
      this.isLoading = false;
      return;
    }

    this.totalStatusPages = Math.ceil(page.total.value / PAGE_SIZE);

    for (let obj of page.hits) {
      obj._source.root_collection = `${obj._source.root}/`;
      let isCollectionFound = false;
      for (let rootKey in this.taxiiService.roots) {
        const root = this.taxiiService.roots[rootKey];
        if (obj._source.root === root.title) {
          const collectionId =
            typeof obj._source.collection === "string"
              ? obj._source.collection
              : obj._source.collection?.id;
          for (let key in root.collections) {
            const col = root.collections[key];

            if (collectionId && col.id === collectionId) {
              obj._source.root_collection += `${col.title}`;
              isCollectionFound = true;
              break;
            }
          }
          break;
        }
      }

      if (Object.keys(this.taxiiService.roots).length === 0 || !isCollectionFound) {
        const collectionTitle =
          obj?._source?.collectionTitle ??
          (typeof obj?._source?.collection === "string"
            ? obj._source.collection
            : obj?._source?.collection?.title);
        if (collectionTitle) obj._source.root_collection += collectionTitle;
      }

      try {
        if (
          this.baseServerUrl(obj._source.taxiiServer) ===
          this.baseServerUrl(this.taxiiService.selectedTaxiiServerUrl)
        ) {
          if (obj._source.res.id !== "N/A" && obj._source.res.status === "pending") {
            try {
              const data: TaxiiStatusDetails = await this.taxiiService.status(
                obj._source.res.id,
                this.rootUrlFromStatus(obj._source.url),
                true,
              );

              obj._source.res = data;
              this.statusTable.push(obj._source);

              // this.submissions.updateSubmission(obj);
            } catch (caught) {
              console.error(caught);

              const err = toApiError(caught);
              console.debug(`**Error code: ${err.status}, URL: ${err.url}**`);
              this.statusTable.push(obj._source);
            }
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

  /**
   * Move to the next or previous page of submissions and reload the table
   * @param direction "right" for the next page, "left" for the previous page
   */
  protected async nextPage(direction: "left" | "right") {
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

  /**
   * Open the details dialog for a submission
   * @param submission a row of the table, or a status found by ID
   * @param search true when opened from a Submission ID search, so the dialog shows no file name
   */
  protected openSubmission(submission: TaxiiSubmission | TaxiiStatusDetails, search = false) {
    let modalRef = this.modalService.open(SubmissionInfoComponent, { size: "xl" });
    modalRef.componentInstance.submission = submission;
    modalRef.componentInstance.search = search;
  }

  /**
   * Look up the submission whose ID is in the Submission ID box and open its details dialog
   */
  protected async getStatus(): Promise<void> {
    await this.envService.checkAuth("/query-stix");

    if (!this.statusId) {
      return;
    }

    this.isSearching = true;

    try {
      const saved: any = await this.submissions.getSubmissionByStatusID(this.statusId);
      const data: any = await this.taxiiService.status(
        saved.res.id,
        this.rootUrlFromStatus(saved.url),
        false,
      );

      if (data.status_code == 404) throw new Error(data);

      this.openSubmission(data, true);
      this.isSearching = false;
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

  /**
   * Reduce a TAXII server URL to its host part, dropping a trailing slash and `taxii/v2.1-os`
   */
  private baseServerUrl(url: string | undefined): string {
    return (url ?? "").replace(/\/+$/, "").replace(/\/taxii\/v2\.1-os$/, "");
  }

  /**
   * Get the API root URL a saved status URL belongs to
   */
  private rootUrlFromStatus(statusUrl: string): string {
    return statusUrl.slice(0, statusUrl.lastIndexOf("status/"));
  }

  /**
   * Build the options for whose submissions to show: the current user, the members of their
   * groups, the groups themselves, and the user's roles other than the built-in ones
   */
  private async getUsers() {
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

  /**
   * Clear the Submission ID box and the saved unsorted order
   */
  protected clear(): void {
    this.unsortedQueryResults = [];
    this.statusId = "";
  }

  /**
   * Sort the submissions table by a column. See `sort` in ../utils for how repeated clicks on a
   * column cycle its sort state.
   * @param col column key to sort by
   * @param table table being sorted; only "status" is used on this page
   */
  protected sort(col: string, table: "objects" | "status") {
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
