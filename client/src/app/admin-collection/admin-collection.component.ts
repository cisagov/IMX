import { toApiError } from "../types/api";
import { AdminCollection, AdminRoot, ServerValidation } from "../types/admin";
import { inputValue } from "../shared/utils/admin.utils";
import {
  Component,
  OnInit,
  Input,
  Output,
  EventEmitter,
  ChangeDetectionStrategy,
} from "@angular/core";
import {
  faChevronLeft,
  faEdit,
  faSave,
  faStop,
  faTrash,
  faTrashAlt,
  faPlus,
  faBan,
  faInfoCircle,
} from "@fortawesome/free-solid-svg-icons";
import { v4 as uuid } from "uuid";
import { AdminService } from "@app/admin-service/admin.service";
import { StixService } from "@app/stix-service.service";

/** Editor for creating and editing a collection. */
@Component({
  selector: "app-admin-collection",
  templateUrl: "./admin-collection.component.html",
  styleUrls: ["./admin-collection.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AdminCollectionComponent implements OnInit {
  @Input() collectionInput: Partial<AdminCollection> = {};
  @Input() apiRootInput = "";
  @Input() collectionsForAllApiRoots: AdminCollection[] = [];
  @Input() apiRoots: AdminRoot[] = [];
  @Output() back: EventEmitter<any>;

  protected readonly faInfoCircle = faInfoCircle;
  protected readonly faChevronLeft = faChevronLeft;
  protected readonly faEdit = faEdit;
  protected readonly faSave = faSave;
  protected readonly faStop = faStop;
  protected readonly faTrash = faTrash;
  protected readonly faTrashAlt = faTrashAlt;
  protected readonly faPlus = faPlus;
  protected readonly faBan = faBan;

  private newObject = true;
  private newMediaType = "";

  protected editingTitle = true;
  protected currentTitle = "";
  protected collection: AdminCollection = { id: "" };
  protected errorMessages: string[] = [];

  protected serverValidation: ServerValidation[] = [
    {
      title: "Check Custom Object",
      checkLenientValue: "DONT_CHECK_CUSTOM_OBJECTS",
      failLenientValue: "DONT_FAIL_CUSTOM_OBJECTS",
      doCheck: true,
      doFail: "true",
      disableBoth: false,
    },
    {
      title: "Check Custom Properties",
      checkLenientValue: "DONT_CHECK_CUSTOM_PROPERTIES",
      failLenientValue: "DONT_FAIL_CUSTOM_PROPERTIES",
      doCheck: true,
      doFail: "true",
      disableBoth: false,
    },
    {
      title: "Check Duplicates",
      checkLenientValue: "DONT_CHECK_DUPLICATES",
      failLenientValue: "DONT_FAIL_DUPLICATES",
      doCheck: true,
      doFail: "true",
      disableBoth: false,
    },
    {
      title: "Check NA Commons",
      checkLenientValue: "DONT_CHECK_NA_COMMONS",
      failLenientValue: "DONT_FAIL_NA_COMMONS",
      doCheck: true,
      doFail: "true",
      disableBoth: false,
    },
    {
      title: "Check Revoked",
      checkLenientValue: "DONT_CHECK_REVOKED",
      failLenientValue: "DONT_FAIL_IF_REVOKED",
      doCheck: true,
      doFail: "true",
      disableBoth: false,
    },
    {
      title: "Check Extensions",
      checkLenientValue: "DONT_EXTENSION_VALIDATE",
      failLenientValue: "DONT_FAIL_EXTENSION_INVALID",
      doCheck: true,
      doFail: "true",
      disableBoth: false,
    },
    {
      title: "Respect Creator",
      checkLenientValue: "DONT_RESPECT_CREATOR",
      failLenientValue: "DONT_FAIL_CREATOR_CONFLICTS",
      doCheck: true,
      doFail: "true",
      disableBoth: false,
    },
    {
      title: "MITRE Validation",
      checkLenientValue: "DONT_MITRE_VALIDATE",
      failLenientValue: "DONT_FAIL_MITRE_INVALID",
      doCheck: true,
      doFail: "true",
      disableBoth: false,
    },
    {
      title: "Remove Empty Array",
      checkLenientValue: "DONT_REMOVE_EMPTY_ARRAYS",
      failLenientValue: "FAIL_EMPTY_ARRAYS",
      doCheck: true,
      doFail: "false",
      disableBoth: false,
    },
    {
      title: "Trim Empty Space",
      checkLenientValue: "DONT_TRIM_URLS",
      failLenientValue: "FAIL_TRIMMED_URLS",
      doCheck: true,
      doFail: "false",
      disableBoth: false,
    },
    {
      title: "Replace SCOs",
      checkLenientValue: "REPLACE_SCOS",
      doCheck: false,
      doFail: "true",
    },
  ];

  protected serverValidationApiRoot: string[] | undefined;
  protected serverValidationCollection: string[] | undefined;

  constructor(
    protected readonly stixService: StixService,
    private readonly adminService: AdminService,
  ) {
    this.back = new EventEmitter();
  }

  /** Initializes the editor from the given collection. */
  public ngOnInit(): void {
    this.newObject = Object.keys(this.collectionInput).length === 0;

    this.collection = { id: "", ...this.collectionInput };

    if (this.collection && !this.collection.description) {
      this.collection.description = "";
    }

    if (this.newObject) {
      this.collection.id = uuid();
      this.collection.can_read = true;
      this.collection.can_write = true;
    }

    if (this.newObject) {
      this.editTitle(true);
    } else {
      this.editTitle(false);
    }

    this.getServerValidation();
  }

  /**
   * Gets every other server validation setting within a range.
   * @param startIndex Index of the first setting of the range.
   * @param endIndex Index after the last setting of the range.
   * @returns The server validation settings.
   */
  private serverValidationList(startIndex: number | null = null, endIndex: number | null = null) {
    let start = 0;
    let end = this.serverValidation.length;
    let evenOnly = true;
    let list = [...this.serverValidation];

    if (startIndex !== null) {
      start = startIndex;
      list = [...this.serverValidation].slice(start);
    }

    if (endIndex !== null) {
      end = endIndex;
      list = [...this.serverValidation].slice(start, end);
    }

    if (evenOnly) {
      list = list.filter((o, i) => i % 2 === 0);
    }

    return list;
  }

  /**
   * Saves the alias of the collection.
   * @returns Promise that resolves with the response of the server.
   */
  private setAlias() {
    return this.adminService.updateCollection(
      this.collection.id,
      this.collection.alias,
      "setAlias",
    );
  }

  /**
   * Saves the title of the collection.
   * @returns Promise that resolves with the response of the server.
   */
  private setTitle() {
    return this.adminService.updateCollection(
      this.collection.id,
      this.collection.title,
      "setTitle",
    );
  }

  /**
   * Saves the media types of the collection.
   * @returns Promise that resolves with the response of the server.
   */
  private setMediaTypes() {
    return this.adminService.updateCollection(
      this.collection.id,
      this.collection.media_types,
      "addMedia_type",
    );
  }

  /**
   * Saves whether the collection can be read.
   * @returns Promise that resolves with the response of the server.
   */
  private setCan_read() {
    return this.adminService.updateCollection(
      this.collection.id,
      this.collection.can_read,
      "setCan_read",
    );
  }

  /**
   * Saves whether the collection can be written.
   * @returns Promise that resolves with the response of the server.
   */
  private setCan_write() {
    return this.adminService.updateCollection(
      this.collection.id,
      this.collection.can_write,
      "setCan_write",
    );
  }

  /**
   * Saves the description of the collection.
   * @returns Promise that resolves with the response of the server.
   */
  private setDescription() {
    return this.adminService.updateCollection(
      this.collection.id,
      this.collection.description,
      "setDescription",
    );
  }

  /**
   * Sorts lenient values alphabetically in place.
   * @param lenients Lenient values to sort.
   */
  private sortLenients(lenients: (string | undefined)[]) {
    lenients.sort(function (a = "", b = "") {
      if (a > b) {
        return 1;
      }
      if (b > a) {
        return -1;
      }
      return 0;
    });
  }

  /**
   * Applies lenient values to the server validation settings of the form.
   * @param serverLenients Lenient values to apply.
   */
  private setLenientValuesFromServer(serverLenients: string[]) {
    serverLenients.forEach((sl: string | undefined) => {
      let checkLenient = this.serverValidation
        .slice(0, 10)
        .find((vl) => vl.checkLenientValue === sl);
      if (checkLenient) {
        checkLenient.doCheck = false;
        checkLenient.doFail = "false";
        checkLenient.disableBoth = true;
      }

      let failLenient = this.serverValidation.slice(0, 8).find((vl) => vl.failLenientValue === sl);
      if (failLenient) {
        failLenient.doFail = "false";
      }

      failLenient = this.serverValidation.slice(8, 10).find((vl) => vl.failLenientValue === sl);
      if (failLenient) {
        failLenient.doFail = "true";
      }

      checkLenient = this.serverValidation.slice(10, 11).find((vl) => vl.checkLenientValue === sl);
      if (checkLenient) {
        checkLenient.doCheck = true;
      }
    });
  }

  /** Loads the server validation settings of the collection. */
  private getServerValidation() {
    // Existing Collection
    this.adminService
      .getLenients(this.apiRootInput, !this.newObject ? this.collection.id : "")
      .then((resp) => {
        this.serverValidationCollection = resp;
        this.sortLenients(this.serverValidationCollection);

        if (!this.newObject) {
          if (resp?.length === 0) {
            this.adminService.getLenients(this.apiRootInput, "").then((resp) => {
              this.serverValidationApiRoot = resp;
              this.sortLenients(this.serverValidationApiRoot);

              if (resp && resp.length > 0) {
                this.setLenientValuesFromServer(resp);
              }
            });
          } else {
            this.setLenientValuesFromServer(resp);
          }
        } else if (resp?.length > 0) {
          this.setLenientValuesFromServer(resp);
        }
      });
  }

  /** Saves the server validation settings when they have changed. */
  private updateServerValidation() {
    let dontCkValidations = [
      ...this.serverValidation.slice(0, 10).filter((o) => !o.doCheck),
      ...this.serverValidation.slice(10, 11).filter((o) => o.doCheck),
    ];
    let dontFailValidations = [
      ...this.serverValidation.slice(0, 8).filter((o) => o.doFail !== "true"),
      ...this.serverValidation.slice(8, 10).filter((o) => o.doFail !== "false"),
    ];
    let validations = [
      ...dontCkValidations.map((o) => o.checkLenientValue),
      ...dontFailValidations.map((o) => o.failLenientValue),
    ];

    this.sortLenients(validations);

    if (JSON.stringify(validations) === JSON.stringify(this.serverValidationCollection)) {
      return;
    }

    if (JSON.stringify(validations) === JSON.stringify(this.serverValidationApiRoot)) {
      return;
    }

    this.adminService
      .postLenients(this.apiRootInput, this.collection.id, validations)
      .then((resp) => {
        return resp;
      })
      .catch((err) => {
        this.handleError(err, "Please check server validation selection");
      });
  }

  /**
   * Toggles a server validation check.
   * @param event Change event of the checkbox.
   * @param obj Server validation setting to toggle.
   */
  protected updateCheck(event: Event, obj: ServerValidation) {
    if (inputValue(event)) {
      obj.doCheck = !obj.doCheck;
      console.info(obj.doCheck);

      if (!obj.doCheck) {
        obj.doFail = "false";
        obj.disableBoth = true;
      } else {
        obj.disableBoth = false;
      }
    }
  }

  /**
   * Closes the editor, saving the collection when requested.
   * @param event `save` to save before closing. Any other value cancels.
   */
  protected async backToMain(event: string | null = null) {
    this.errorMessages = [];

    if (event === "save") {
      const emitObj = { type: "save-collection", data: this.collection };

      if (this.newObject) {
        this.adminService
          .postCollection(this.collection, true)
          .then(() => {
            setTimeout(() => {
              this.updateServerValidation();
            }, 1000);

            const data = {
              cId: this.collection.id,
              readers: [],
              writers: [],
            };

            this.adminService
              .updateApiRootRW(this.apiRootInput, data)
              .then(() => {
                if (this.errorMessages.length === 0) {
                  this.back.emit(emitObj);
                }
              })
              .catch((err: unknown) => {
                this.handleError(err, "Please check Collection assignment to API Root.");
              });
          })
          .catch((err) => {
            this.handleError(err, "Please check Collection parameters.");
          });
      } else {
        try {
          await this.adminService.postCollection(this.collection, false);

          if (this.errorMessages.length !== 0) return;

          setTimeout(() => {
            this.updateServerValidation();
          }, 1000);
          let fullRootList = this.getFullList();

          let allRootTasks$ = [];
          for (let r of fullRootList) {
            let foundCollectionRWs = r.rws?.find((rw) => rw.cId === this.collection.id);
            if (foundCollectionRWs) {
              if (!this.collection.can_read) {
                foundCollectionRWs.readers = [];
              }

              if (!this.collection.can_write) {
                foundCollectionRWs.writers = [];
              }
            }

            let payload = {
              fragment: r.fragment,
              apiRoot: r.apiRoot,
              rws: r.rws,
            };

            let task = await this.adminService.postApiRoot(payload, false);
            allRootTasks$.push(task);
          }

          console.info(allRootTasks$);
          this.back.emit(emitObj);
        } catch (error) {
          const err = toApiError(error);
          this.handleError(err, "Please check Collection parameters.");
        }
      }
    } else {
      const emitObj = { type: "cancel" };
      this.back.emit(emitObj);
    }
  }

  /**
   * Gets the API roots the collection is assigned to.
   * @returns The API roots that include the collection.
   */
  private getFullList() {
    return this.apiRoots.filter((root) => {
      if (root.rws) {
        return root.rws.some((rw) => rw.cId === this.collection.id);
      }
      return false;
    });
  }

  /**
   * Enables or disables editing of the title.
   * @param enableEdit True to enable editing, false to disable it.
   */
  protected editTitle(enableEdit = true) {
    if (enableEdit) {
      this.editingTitle = true;
    } else {
      this.editingTitle = false;
    }

    if (this.collection.title) {
      this.currentTitle = this.collection.title;
    } else {
      this.currentTitle = "";
    }
  }

  /** Applies the edited title. */
  protected saveTitle() {
    this.collection.title = this.currentTitle;
    this.editingTitle = false;
  }

  /** Discards the edited title. */
  protected cancelTitle() {
    this.editingTitle = false;
    this.currentTitle = "";
  }

  /** Adds the entered media type to the collection. */
  protected addMediaType() {
    if (this.collection.media_types) {
      this.collection.media_types.push(this.newMediaType);
    } else {
      this.collection["media_types"] = [];
      this.collection.media_types.push(this.newMediaType);
    }
    this.newMediaType = "";
  }

  /**
   * Removes a media type from the collection.
   * @param index Position of the media type to remove.
   */
  protected removeMediaType(index: number) {
    this.collection.media_types?.splice(index, 1);
  }

  /**
   * Displays an error message in the editor.
   * @param error Error to report.
   * @param defaultMsg Message shown when the error has no description.
   */
  private handleError(error: unknown, defaultMsg = "") {
    const err = toApiError(error);
    if (err.status >= 400 && err.description) {
      this.errorMessages.push("Error: " + err.description);
      setTimeout(() => {
        this.errorMessages = [];
      }, 8000);
    } else {
      this.errorMessages.push("Error: " + defaultMsg);
      setTimeout(() => {
        this.errorMessages = [];
      }, 8000);
    }
  }
}
