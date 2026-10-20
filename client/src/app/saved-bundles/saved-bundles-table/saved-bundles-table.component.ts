import {
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  ChangeDetectionStrategy,
} from "@angular/core";
import { MatDialog } from "@angular/material/dialog";
import { Router } from "@angular/router";
import {
  faAngleDown,
  faAngleUp,
  faArrowLeft,
  faArrowRight,
  faBan,
  faCheck,
  faCloud,
  faCopy,
  faEdit,
  faFileDownload,
  faHdd,
  faReply,
  faSave,
  faSearch,
  faTimes,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { NgbModal, NgbModalRef } from "@ng-bootstrap/ng-bootstrap";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { EnvService } from "@app/env-service/env.service";
import { StixService } from "../../stix-service.service";
import { toApiError } from "../../types/api";
import {
  ProfileBundle,
  SavedBundle,
  SavedBundleEvent,
  savedBundleSource,
  SelectedBundle,
} from "../../types/saved-bundles";
import { SavedBundlesDialogComponent } from "../saved-bundles-dialog/saved-bundles-dialog.component";
import { SavedBundlesService } from "../saved-bundles-service/saved-bundles.service";

@Component({
  selector: "app-saved-bundles-table",
  templateUrl: "./saved-bundles-table.component.html",
  styleUrls: ["./saved-bundles-table.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class SavedBundlesTableComponent implements OnInit {
  @Input("mode") mode: string = "basic";
  @Output() bundleStatus = new EventEmitter<SavedBundleEvent>();

  // Protected Vars

  protected faArrowRight = faArrowRight;
  protected faArrowLeft = faArrowLeft;
  protected faEdit = faEdit;
  protected faTrash = faTrash;
  protected faArrowCircleRight = faReply;
  protected faSave = faSave;
  protected faBan = faBan;
  protected faCloud = faCloud;
  protected faHdd = faHdd;
  protected faAngleUp = faAngleUp;
  protected faAngleDown = faAngleDown;
  protected faSearch = faSearch;
  protected faCheck = faCheck;
  protected faCopy = faCopy;
  protected faTimes = faTimes;
  protected faDownload = faFileDownload;

  protected bundleRowNumber: number = -1;
  protected currentPage: number = 1;
  protected totalPages: number = 0;
  protected size: number = 0;
  protected colspan: number = 8;
  protected editingIndex: number = -1;

  protected savedBundlesTable: any[] = [];
  protected unsortedTable: any[] = [];
  protected selectionOptions: string[] = [];

  protected currBundle: any = {};

  protected sortKey: string = "";
  protected currentSelection: string = "";
  protected searchText: string = "";
  protected currentSelectedBundleName: string = "";
  protected editingNameText: string = "";

  protected isLoading: boolean = false;
  protected isSaving: boolean = false;
  protected nameCheck: boolean = true;
  protected isSearching: boolean = false;
  protected isFindingBundle: boolean = false;
  protected editingName: boolean = false;

  protected searchType: "name" | "report" = "name";

  protected newBundle: SavedBundle = {
    bundle: [],
    name: "",
    reportNo: 0,
    tlp: "",
    created: "",
    modified: "",
    submissionID: "",
    publicationServer: "",
    publicationRoot: "",
    publicationStatus: "",
    internal_status: "TBD",
  };

  // Private Vars

  private path: string = "";

  private searchDebounceTimer: any;

  private currentSelectedBundle: SelectedBundle | null = null;

  private errorModal?: NgbModalRef;

  constructor(
    public stixService: StixService,
    private readonly router: Router,
    private readonly savedBundlesService: SavedBundlesService,
    public matDialog: MatDialog,
    public modalService: NgbModal,
    public announcementService: AnnouncementService,
    public envService: EnvService,
  ) {}

  // Public Functions

  public activateSave(state: "show" | "hide"): void {
    switch (state) {
      case "show":
        this.isSaving = true;
        break;
      case "hide":
        this.isSaving = false;
        break;
    }
  }

  public cancelBundleNameEdit(event: Event | null = null): void {
    this.editingIndex = -1;
    this.editingName = false;
    this.editingNameText = "";
    if (event) event.stopPropagation();
  }

  public changeNewBundle(event: Event): void {
    this.newBundle.internal_status = this.eventValue(event);
    if (this.eventValue(event) === "") {
      this.newBundle.internal_status = "TBD";
    }
  }

  public changeShowSavedBundles(i: number): void {
    if (this.bundleRowNumber === i) {
      this.bundleRowNumber = -1;
      this.currBundle = {};
    } else {
      this.bundleRowNumber = i;
      this.currBundle = JSON.parse(this.savedBundlesTable[i]._source.bundle);
    }
  }

  public async clearSearchCompletely(): Promise<void> {
    this.searchText = "";
    this.isSearching = false;
    this.currentPage = 1;
    this.sortKey = "";
    this.bundleRowNumber = -1;
    this.savedBundlesTable = [];

    this.currentPage = 1;
    this.isLoading = true;
    await this.setSavedBundlesTable(
      this.currentPage,
      this.sortKey,
      this.currentSelection,
      undefined,
    );
  }

  public continueOverwrite(bool: boolean): void {
    if (bool) {
      this.errorModal?.close("confirm");
    } else {
      this.errorModal?.close("cancel");
    }
  }

  public async copyBundle(obj: ProfileBundle): Promise<void> {
    await this.envService.checkAuth("/my-profile");

    let currentUser = this.envService.getUsername();

    const newObj: SavedBundle = {
      ...obj._source,
      user: currentUser,
      "@created_timestamp": new Date().toISOString(),
      name: `${obj._source.name} COPY`,
    };

    await this.savedBundlesService.postSavedBundle(newObj);
  }

  public async deleteBundle(obj: SelectedBundle): Promise<void> {
    this.modalService.dismissAll();
    await this.envService.checkAuth("/my-profile");
    const dialogRef = this.matDialog.open(SavedBundlesDialogComponent, {
      data: { mode: "Delete", table: "profile", bundle: obj },
      minHeight: "150px",
      maxHeight: "750px",
      width: `${window.innerWidth / 1.5}px`,
      position: {
        top: "150px",
      },
    });

    dialogRef.afterClosed().subscribe(async (result) => {
      console.log(result);
      if (result.delete && result.delete === true) {
        this.isLoading = true;
        await this.savedBundlesService.deleteSavedBundle(result.bundle._id);
        await this.setSavedBundlesTable(
          this.currentPage,
          this.sortKey,
          this.currentSelection,
          undefined,
        );
      }
    });
  }

  public async editBundle(obj: SelectedBundle): Promise<void> {
    await this.envService.checkAuth("/my-profile");
    if (this.path === "bundle" || this.path === "guided") {
      let temp: SavedBundleEvent = {
        status: "load",
        bundle: obj,
        name: "",
        destination: "profile",
      };

      temp.name = savedBundleSource(obj).name;

      this.bundleStatus.emit(temp);
    } else {
      const dialogRef = this.matDialog.open(SavedBundlesDialogComponent, {
        data: { mode: "Edit", table: "profile", bundle: obj },
        minHeight: "150px",
        maxHeight: "750px",
        width: `${window.innerWidth / 1.5}px`,
        position: {
          top: "150px",
        },
      });

      dialogRef.afterClosed().subscribe((result) => {
        if (result.result && result.result === "send") {
          this.router.navigateByUrl("/bundle", { state: result });
        }
      });
    }
  }

  public editBundleName(event: Event, i: number, bundleName: string): void {
    this.editingIndex = i;
    this.editingName = true;
    this.editingNameText = bundleName;
    event.stopPropagation();
  }

  public async internalStatusChange(event: Event, obj: SelectedBundle): Promise<void> {
    let timestamp = new Date().toString();
    let timeArr = timestamp.split("(");
    let timezone = timeArr[1];
    let zoneArr = timezone.split(" ");
    let zoneString = "";
    for (let word of zoneArr) {
      zoneString += word.substring(0, 1);
    }
    let timeString = `${timestamp.substring(0, 24)} ${zoneString}`;
    this.isLoading = true;

    const source = savedBundleSource(obj);
    source.internal_status = this.eventValue(event);
    source.modified = timeString;
    try {
      await this.savedBundlesService.updateSavedBundle(obj);
    } finally {
      this.isLoading = false;
    }
  }

  public async loadBundle(obj: ProfileBundle): Promise<void> {
    if (obj._source?.bundle) {
      this.stixService.hasObjectsToLoad = true;
      this.stixService.objectsToLoad = [...obj._source.bundle];
      this.stixService.importReportName = obj._source.name;

      let urlArr = window.location.href.split("/");
      if (urlArr[urlArr.length - 1] === "guided") {
        this.router.navigate(["/", "guided"]);
      } else {
        this.router.navigate(["/", "bundle"]);
      }
    }
  }

  public newBundleNameChange(event: Event): void {
    if (this.eventValue(event) === "") {
      this.nameCheck = true;
      return;
    }

    for (let bundle of this.stixService.savedBundles) {
      if (bundle.name === this.eventValue(event)) {
        this.nameCheck = true;
        return;
      }
    }

    this.nameCheck = false;
  }

  public async nextPage(direction: number | "left" | "right") {
    await this.envService.checkAuth("/my-profile");
    this.reset();

    if (typeof direction === "string") this.updatePageNumber(direction);

    if (!this.isSearching) {
      await this.setSavedBundlesTable(
        this.currentPage,
        this.sortKey,
        this.currentSelection,
        undefined,
      );
    } else {
      await this.searchingNextPage();
    }
  }

  public async ngOnInit(): Promise<void> {
    this.currentSelection = this.envService.getUsername();
    this.selectionOptions = [this.currentSelection];

    if (this.envService.getUserArr.length === 0) {
      await this.envService.waitUser();
    }

    this.pushSelectionOptions();
    this.setColSpan();

    let urlArr = window.location.href.split("/");
    this.path = urlArr[urlArr.length - 1];
    this.size = 10;

    if (this.stixService.reportName && this.mode == "saving") {
      this.searchText = "";
      this.currentSelectedBundleName = this.stixService.reportName;
    }
    await this.nextPage(1);
  }

  public async onUserChange(_event: Event): Promise<void> {
    this.bundleRowNumber = -1;
    this.savedBundlesTable = [];
    if (this.currentSelection.includes("group")) this.searchText = "";
    this.nextPage(1);
  }

  public onSearchInput(): void {
    clearTimeout(this.searchDebounceTimer);
    if (!this.searchText) {
      this.clearSearchCompletely();
      return;
    }
    this.searchDebounceTimer = setTimeout(() => {
      this.setSearchPage();
      this.searchBundles();
    }, 300);
  }

  public async renameBundle(event: Event, bundle: ProfileBundle, modal: unknown): Promise<void> {
    try {
      event.stopPropagation();

      await this.renameProfileBundle(event, bundle, modal);
    } catch (err) {
      console.error("Error occurred while renaming", err);
      this.editingName = false;
      this.editingNameText = "";
      this.editingIndex = -1;
    }
  }

  public saveBundle(newBundle: SelectedBundle, isNew: boolean, modal: unknown = null): void {
    let temp: SavedBundleEvent = {
      status: "save",
      isNew: isNew,
      bundle: newBundle,
      name: "",
      destination: "profile",
    };

    if (isNew === true) temp.bundle = this.newBundle;

    temp.name = savedBundleSource(newBundle).name;

    if (!isNew) {
      this.errorModal = this.modalService.open(modal, { centered: true });
      this.errorModal.result.then((res) => {
        if (res === "confirm") {
          this.bundleStatus.emit(temp);
        }
      });
    } else {
      this.bundleStatus.emit(temp);
    }
  }

  public async searchBundleName(modal: any): Promise<void> {
    try {
      this.isFindingBundle = true;
      let isNew = false;

      const query = {
        term: {
          "name.keyword": this.currentSelectedBundleName,
        },
      };

      const result: any = await this.savedBundlesService.getSavedBundles(
        1,
        "na",
        this.currentSelection,
        query,
      );

      if (result?.data?.hits.length >= 1) {
        this.currentSelectedBundle = result.data.hits[0];
        this.currentSelectedBundleName = result.data.hits[0]._source.name;
      } else {
        isNew = true;
        this.currentSelectedBundle = this.newBundle;
        savedBundleSource(this.currentSelectedBundle).name = this.currentSelectedBundleName;
      }

      if (this.currentSelectedBundle) this.saveBundle(this.currentSelectedBundle, isNew, modal);
    } catch (err) {
      if (toApiError(err).status === 404) {
        this.currentSelectedBundle = this.newBundle;
        this.currentSelectedBundle.name = this.currentSelectedBundleName;
        this.saveBundle(this.currentSelectedBundle, true, modal);
      } else {
        console.error("Error while saving bundle", err);
      }
    } finally {
      this.isFindingBundle = false;
    }
  }

  public selectCurrentBundle(obj: SelectedBundle): void {
    this.currentSelectedBundleName = savedBundleSource(obj).name;
    this.currentSelectedBundle = obj;
  }

  public setSearchType(event: Event): void {
    const value = this.eventValue(event);
    if (value !== "name" && value !== "report") return;
    this.searchType = value;
    if (this.searchText) {
      this.searchBundles();
    }
  }

  public async sortTable(col: string): Promise<void> {
    await this.envService.checkAuth("/my-profile");
    //Determine sort key
    if (this.sortKey === "") {
      this.sortKey = `${col}-desc`;
    } else {
      let splitKey = this.sortKey.split("-");

      if (splitKey[0] === col) {
        if (splitKey[1] === "desc") {
          this.sortKey = `${col}-asc`;
        } else {
          this.sortKey = "";
        }
      } else {
        this.sortKey = `${col}-desc`;
      }
    }

    this.sortProfile(col);
  }

  public trimBundleName(): void {
    this.currentSelectedBundleName = this.currentSelectedBundleName.trim();
  }

  // Private Functions

  private eventValue(event: Event): string {
    const target = event.target;
    return target instanceof HTMLInputElement || target instanceof HTMLSelectElement
      ? target.value
      : "";
  }

  private pushSelectionOptions(): void {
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
  }

  private async renameProfileBundle(
    event: Event,
    bundle: ProfileBundle,
    modal: unknown,
  ): Promise<void> {
    if (bundle._source.name === this.editingNameText) {
      this.cancelBundleNameEdit(event);
      return;
    }

    const query = {
      query_string: {
        query: this.editingNameText,
        fields: ["name.keyword"],
      },
    };

    const result: any = await this.savedBundlesService.getSavedBundles(
      1,
      "na",
      this.currentSelection,
      query,
    );

    if (result?.data?.hits.length === 1) {
      this.errorModal = this.modalService.open(modal, { centered: true });
    } else {
      let temp: SavedBundleEvent = {
        status: "save",
        isNew: false,
        bundle: bundle,
        name: this.editingNameText,
        destination: "profile",
        isChangingName: true,
      };

      if (this.mode !== "basic") {
        this.bundleStatus.emit(temp);
        return;
      }

      const tempBundle: ProfileBundle = {
        ...bundle,
        _source: { ...bundle._source, name: this.editingNameText },
      };

      await this.savedBundlesService.updateSavedBundle(tempBundle);

      bundle._source.name = this.editingNameText;
      this.editingName = false;
      this.editingNameText = "";
      this.editingIndex = -1;
    }
  }

  private reset(): void {
    this.savedBundlesTable = [];
    this.unsortedTable = [];

    this.isLoading = true;
    this.isSearching = false;

    this.bundleRowNumber = -1;
    this.sortKey = "";

    this.cancelBundleNameEdit();
  }

  private async searchBundles(): Promise<void> {
    if (!this.searchText) {
      this.isSearching = false;
      return;
    }

    let query = undefined;

    if (this.searchType === "name") {
      query = {
        query_string: {
          query: `*${this.searchText}*`,
          fields: ["name"],
          default_operator: "AND",
        },
      };
    } else if (this.searchType === "report") {
      if (!Number(this.searchText)) {
        this.isLoading = false;
        this.isSearching = false;
        return;
      }

      const reportNo = Number(this.searchText);
      query = {
        query_string: {
          query: reportNo,
          fields: ["reportNo"],
        },
      };
    }

    await this.setSavedBundlesTable(1, "na", this.currentSelection, query);
  }

  private async searchingNextPage(): Promise<void> {
    if (this.sortKey) {
      this.isLoading = true;
      await this.sortProfile(this.sortKey.split("-")[0]);
      this.isLoading = false;
    } else {
      this.searchBundles();
    }
  }

  private setColSpan(): void {
    switch (this.mode) {
      case "saving":
      case "loading":
        this.colspan = 7;
        break;
      default:
        this.colspan = 9;
    }
  }

  private async setSavedBundlesTable(
    page: number,
    sortKey: string,
    currentSelection: string,
    query: any = undefined,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      this.savedBundlesService
        .getSavedBundles(page, sortKey, currentSelection, query)
        .then((res: any) => {
          this.savedBundlesTable = res.data.hits.hits;
          this.totalPages = Math.ceil(res.data.hits.total.value / this.size);
          resolve();
        })
        .catch((err) => {
          reject(err);
        })
        .finally(() => {
          this.isLoading = false;
        });
    });
  }

  private setSearchPage(): void {
    this.currentPage = 1;
  }

  private async sortProfile(col: string): Promise<void> {
    this.isLoading = true;
    let varType = "string";

    if (col === "reportNo") {
      varType = "number";
    }

    const query =
      this.searchType === "name"
        ? {
            query_string: {
              query: `*${this.searchText}*`,
              fields: ["name"],
            },
          }
        : {
            query_string: {
              query: Number(this.searchText),
              fields: ["reportNo"],
            },
          };

    const sortKey = !this.sortKey ? "na" : `${this.sortKey}-${varType}`;

    let result: any =
      !this.isSearching ||
      !this.searchText ||
      (this.searchType === "report" && !Number(this.searchText))
        ? await this.savedBundlesService.getSavedBundles(1, sortKey, this.currentSelection, "")
        : await this.savedBundlesService.getSavedBundles(1, sortKey, this.currentSelection, query);

    if (!this.isSearching) {
      if (result.hits) {
        this.stixService.serverSavedBundles = result.hits;
      }
    } else if (result.data?.hits) {
      this.savedBundlesTable = result.data.hits.hits;
      this.totalPages = Math.ceil(result.data.hits.total.value / this.size);
    }

    this.isLoading = false;
  }

  private updatePageNumber(direction: "left" | "right"): void {
    switch (direction) {
      case "right":
        this.currentPage++;
        break;
      case "left":
        this.currentPage--;
        break;
    }
  }
}
