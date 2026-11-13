import { toApiError } from "../types/api";
import {
  AdminCollection,
  AdminRoot,
  RootCollections,
  CollectionRoles,
  ApiRootConfig,
  ServerValidation,
} from "../types/admin";
import { inputValue, emptyApiRoot } from "../shared/utils/admin.utils";
import {
  Component,
  OnInit,
  Input,
  Output,
  EventEmitter,
  ChangeDetectionStrategy,
} from "@angular/core";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import {
  faChevronLeft,
  faEdit,
  faSave,
  faStop,
  faTrash,
  faTrashAlt,
  faPlus,
  faList,
  faBan,
  faInfoCircle,
} from "@fortawesome/free-solid-svg-icons";
import { AdminRwComponent } from "../dialogs/admin-rw/admin-rw.component";
import { StixService } from "@app/stix-service.service";
import { v4 as uuid } from "uuid";
import { EnvService } from "../env-service/env.service";
import { AdminService } from "@app/admin-service/admin.service";
import { TaxiiService } from "@app/taxii-service/taxii.service";
/**
 * Editor for one API root: its details, the collections assigned to it with the roles that may
 * read and write each one, and the validation checks it relaxes.
 *
 * The same editor creates an API root and edits an existing one.
 */
@Component({
  selector: "app-admin-api-root",
  templateUrl: "./admin-api-root.component.html",
  styleUrls: ["./admin-api-root.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AdminApiRootComponent implements OnInit {
  /** The API root to edit. An empty object starts a new one. */
  @Input() apiRootInput: Partial<AdminRoot> = {};
  /** The collections already assigned to this API root. */
  @Input() apiRootCollectionsInput: RootCollections | null = null;
  /** Every collection on the TAXII server, so an existing one can be assigned. */
  @Input() collectionsForAllApiRoots: AdminCollection[] = [];
  /** Emits when the editor closes: `save-api-root` with the saved API root, or `cancel`. */
  @Output() back: EventEmitter<any>;

  /** The API root's details as they are being edited. */
  protected apiRoot: ApiRootConfig = emptyApiRoot();
  /** The collections assigned to the API root, each with its readers and writers. */
  protected rws: CollectionRoles[] = [];
  /** The API root's segment in TAXII URLs. */
  protected fragment = "";
  /** True when the editor is creating an API root. */
  protected newObject = true;
  protected newVersion = "";
  protected newReaders: CollectionRoles | null = null;
  protected newRW: { cId: string | null; reader: string | null; writer: string | null } | null =
    null;
  protected editingFragment = false;
  protected currentFragment = "";
  protected errorMessages: string[] = [];
  private modalRef: any;
  /** The collections assigned to the API root, including ones added here that are not saved yet. */
  protected collections: AdminCollection[] = [];

  protected readonly faEdit = faEdit;
  protected readonly faSave = faSave;
  protected readonly faStop = faStop;
  protected readonly faTrash = faTrash;
  protected readonly faTrashAlt = faTrashAlt;
  protected readonly faPlus = faPlus;
  protected readonly faList = faList;
  protected readonly faChevronLeft = faChevronLeft;
  protected readonly faBan = faBan;
  protected readonly faInfoCircle = faInfoCircle;

  private serverRootURL = "";

  /**
   * The validation checks the TAXII server can run when objects are submitted, with this API
   * root's setting for each: whether the check runs, and whether an object that fails it is
   * rejected.
   *
   * Each entry names the TAXII "lenient" values that relax it. The order matters, because the
   * code reads the list by position: entries 0 to 7 have a fail option that is on unless relaxed,
   * entries 8 and 9 have one that is off unless switched on, and entry 10 is a single switch.
   */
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

  /**
   * The relaxed checks as last read from the TAXII server, sorted, to tell whether the form
   * changed them.
   */
  private serverValidationApiRoot: string[] | undefined;

  constructor(
    protected readonly modalService: NgbModal,
    protected readonly stixService: StixService,
    private readonly envService: EnvService,
    private readonly adminService: AdminService,
    protected readonly taxiiService: TaxiiService,
  ) {
    this.back = new EventEmitter();

    this.newRW = {
      cId: null,
      reader: null,
      writer: null,
    };
  }

  /** Copies the input into editable state and loads the checks the API root relaxes. */
  public ngOnInit(): void {
    this.newObject = Object.keys(this.apiRootInput).length === 0;

    this.apiRoot = { ...emptyApiRoot(), ...this.apiRootInput.apiRoot };

    this.apiRoot.versions =
      this.apiRootInput.apiRoot?.versions && this.apiRootInput.apiRoot.versions.length > 0
        ? this.apiRootInput.apiRoot.versions.slice()
        : [];
    this.apiRoot.max_content_length = this.apiRoot.max_content_length
      ? this.apiRoot.max_content_length
      : 1048576;
    this.fragment = this.apiRootInput.fragment ?? "";
    this.rws = this.apiRootInput.rws ? this.apiRootInput.rws.slice() : [];
    this.collections =
      this.apiRootCollectionsInput?.collections &&
      this.apiRootCollectionsInput.collections.length > 0
        ? this.apiRootCollectionsInput.collections.slice()
        : [];

    if (this.apiRoot && !this.apiRoot.description) {
      this.apiRoot.description = "";
    }

    if (this.apiRoot && !this.apiRoot.versions) {
      this.apiRoot.versions = [];
    }

    if (this.newObject) {
      this.editFragment();
    } else {
      this.doNotEditFragment();
    }

    this.serverRootURL = `${this.envService.getConfigObj("taxiiServer", "url")}taxii/${this.envService.getConfigObj("taxiiServer", "apiVersion")}/`;

    this.addVersion("application/taxii+json;version=2.1");
    this.newVersion = "";

    this.getServerValidation();
  }

  /** The collection with this id among those assigned to the API root. */
  protected getCollectionInAPIRoot(cid: string) {
    return this.collections.find((c) => c.id === cid);
  }

  private setFragment() {
    if (this.apiRoot.alias) this.adminService.updateApiRootAlias(this.fragment, this.apiRoot.alias);
  }

  /**
   * Saves the API root. Once that works, saves its relaxed checks and reports back to the admin
   * page.
   */
  private saveApiRoot(
    emitObj: { type: string; data: AdminRoot; collection: AdminCollection[] },
    apiRoot: AdminRoot,
  ) {
    let create;
    emitObj.data["collections"] = [...this.collections];
    delete apiRoot.collections;

    if (this.newObject) {
      // New object
      create = true;
    } else {
      // Update existing object
      create = false;
    }

    this.adminService
      .postApiRoot(apiRoot, create)
      .then((resp) => {
        if (this.errorMessages.length === 0) {
          setTimeout(() => {
            this.updateServerValidation();
            this.back.emit(emitObj);
          }, 500);
        }
        return resp;
      })
      .catch((err: unknown) => {
        this.handleError(err, "Please check API Root parameters.");
      });
  }

  /**
   * Closes the editor. On save, collections that were newly created here are saved first, then
   * the API root.
   */
  protected async backToMain(event: string | null = null) {
    this.errorMessages = [];

    let apiRoot = {
      fragment: this.fragment,
      apiRoot: this.apiRoot,
      rws: this.rws,
    };

    if (event === "save") {
      let emitObj = {
        type: "save-api-root",
        data: apiRoot,
        collection: this.collections,
      };

      const newCollections = this.collections.filter((c) => {
        const isNew = c.new === true;
        delete c.new;
        return isNew;
      });

      // Iterate to create new collections, after completed, then save API Root
      if (newCollections.length > 0) {
        let addNewCollectionTasks$ = [];
        try {
          for (let collection of newCollections) {
            addNewCollectionTasks$.push(await this.adminService.postCollection(collection, true));
          }

          this.saveApiRoot(emitObj, apiRoot);
        } catch (error) {
          const err = toApiError(error);
          this.handleError(err, "Please check Collection parameters.");
          console.error(err);
          console.error(addNewCollectionTasks$);
        }
      } else {
        this.saveApiRoot(emitObj, apiRoot);
      }
    } else {
      const emitObj = { type: "cancel" };
      this.back.emit(emitObj);
    }
  }

  /** Lets the URL segment be typed, showing a placeholder until one is. */
  private editFragment() {
    this.editingFragment = true;

    if (!this.fragment) {
      this.fragment = "{api-root}";
    }
  }

  /** Shows the URL segment as fixed text. An existing API root keeps its segment. */
  private doNotEditFragment() {
    this.editingFragment = false;
  }

  private saveFragment() {
    this.editingFragment = false;
    this.fragment = this.currentFragment.split(" ").join("-");
  }

  private cancelFragment() {
    this.editingFragment = false;
    this.currentFragment = "";
  }

  /** Takes the URL segment as it is typed. */
  protected updateRoot(event: Event) {
    if (inputValue(event)) {
      this.fragment = inputValue(event);
    }
  }

  /** Clears the placeholder when the URL segment field is entered. */
  protected focusRoot() {
    if (this.fragment === "{api-root}") {
      this.fragment = "";
    }
  }

  /** Puts the placeholder back when the URL segment field is left empty. */
  protected focusOutRoot() {
    if (this.fragment === "") {
      this.fragment = "{api-root}";
    }
  }

  /** Adds a media type the API root accepts, unless it is blank or already listed. */
  protected addVersion(newVersion: string | null = null) {
    const version = (newVersion ?? this.newVersion).trim();
    if (version && !this.apiRoot.versions.includes(version)) this.apiRoot.versions.push(version);
    this.newVersion = "";
  }

  protected addReaders() {
    if (this.newReaders) this.rws.push(this.newReaders);
  }

  /** Removes one of the media types the API root accepts. */
  protected removeVersion(index: number) {
    this.apiRoot.versions.splice(index, 1);
  }

  /**
   * Opens the access dialog to assign a collection to this API root, or to change who may read
   * and write one that is already assigned.
   */
  protected upsertRW(inputRW: CollectionRoles | null = null) {
    this.modalRef = this.modalService.open(AdminRwComponent, { size: "lg", scrollable: true });

    const rw: CollectionRoles = inputRW
      ? { ...inputRW, readers: [...inputRW.readers], writers: [...inputRW.writers] }
      : { cId: uuid(), readers: [], writers: [] };

    this.modalRef.componentInstance.rw = rw;

    if (inputRW) {
      this.modalRef.componentInstance.newRW = false;
    } else {
      this.modalRef.componentInstance.newRW = true;
    }

    this.modalRef.componentInstance.collectionTitle =
      inputRW && this.getCollectionInAPIRoot(inputRW.cId)
        ? this.getCollectionInAPIRoot(inputRW.cId)?.title
        : "";

    this.modalRef.componentInstance.collectionsForAllApiRoots = this.collectionsForAllApiRoots;

    this.modalRef.componentInstance.collectionsExisting = this.collections;

    this.modalRef.result.then((resp: any) => {
      switch (resp.type) {
        case "add": {
          this.rws.push(resp.rw);
          this.collections.push({
            id: resp.rw.cId,
            title: resp.title,
            new: !resp.useExistingCollection,
            can_read: true,
            can_write: true,
          });
          break;
        }
        case "update": {
          const index = this.rws.findIndex((x) => x.cId === resp.rw.cId);
          this.rws.splice(index, 1, resp.rw);
          break;
        }
        default:
          break;
      }
    });
  }

  /** Takes a collection's access entry off the API root. It applies when the API root is saved. */
  protected removeRW(index: number) {
    this.rws.splice(index, 1);
  }

  /**
   * Shows the server's description of a failure, or the given message when it has none, for eight
   * seconds.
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

  /** Loads the checks the TAXII server relaxes for this API root and shows them in the form. */
  private getServerValidation() {
    // Existing Collection
    if (!this.apiRootInput?.fragment) return;

    this.adminService.getLenients(this.apiRootInput.fragment, "").then((resp) => {
      this.serverValidationApiRoot = resp;
      this.sortLenients(this.serverValidationApiRoot);

      if (resp && resp.length > 0) {
        this.setLenientValuesFromServer(resp);
      }
    });
  }

  /** Turns the lenient values the TAXII server reports into the form's check and fail settings. */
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

  /** Sorts lenient values A to Z in place, so two lists can be compared. */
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
   * Switches a check on or off. A check that does not run cannot reject an object, so its fail
   * option is switched off and locked.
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

  /** Saves the relaxed checks, unless the form still matches what the TAXII server has. */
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

    if (JSON.stringify(validations) === JSON.stringify(this.serverValidationApiRoot)) {
      return;
    }

    if (this.apiRootInput.fragment)
      this.adminService
        .postLenients(this.apiRootInput.fragment, "", validations)
        .then((resp) => {
          return resp;
        })
        .catch((err) => {
          this.handleError(err, "Please check server validation selection");
        });
  }
}
