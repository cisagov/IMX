import { toApiError } from "../types/api";
import {
  AdminCollection,
  AdminRoot,
  RootCollections,
  CollectionRoles,
  RoleDetails,
  RolePrivilege,
  ValueChangeEvent,
} from "../types/admin";
import { inputValue, emptyPrivilege } from "../shared/utils/admin.utils";
import { Component, OnInit, Input, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { StixService } from "@app/stix-service.service";
import { faBan, faSave } from "@fortawesome/free-solid-svg-icons";
import { AdminService } from "@app/admin-service/admin.service";

/** Dialog for creating a role and editing a collection permission of a role. */
@Component({
  selector: "app-admin-role",
  templateUrl: "./admin-role.component.html",
  styleUrls: ["./admin-role.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AdminRoleComponent implements OnInit {
  @Input() roleDetailInput: RolePrivilege | null = null;
  @Input() roleDetails: RoleDetails = { privileges: [] };
  @Input() role = "";
  @Input() collections: AdminCollection[] = [];
  @Input() apiRootsInput: AdminRoot[] = [];
  @Input() apiRootsCollections: RootCollections[] = [];

  protected readonly faBan = faBan;
  protected readonly faSave = faSave;

  protected currentCollection: AdminCollection | undefined;
  protected currentCollectionId = "";
  protected currentRoot: AdminRoot | null = null;
  protected currentRootTitle = "";
  protected roleDetailPrev: RolePrivilege | null = null;
  protected currentCollectionPrev: AdminCollection | null = null;
  protected errorMessages: string[] = [];
  protected roleType = 0;
  protected collectionsWithRoot: AdminCollection[] = [];
  protected roleDetail: RolePrivilege = emptyPrivilege();
  protected apiRoots: AdminRoot[] = [];

  private rootsToSave: string[] = [];
  private collectionsToSave: string[] = [];

  protected collectionPerRolePermission = {
    can_read: true,
    can_write: true,
  };

  constructor(
    protected readonly activeModal: NgbActiveModal,
    protected readonly stixService: StixService,
    protected readonly adminService: AdminService,
  ) {}

  /** Initializes the dialog from the given role and permission. */
  public ngOnInit(): void {
    if (this.roleDetailInput) {
      this.roleDetail = JSON.parse(JSON.stringify(this.roleDetailInput));
    }
    if (this.apiRootsInput) {
      this.apiRoots = JSON.parse(JSON.stringify(this.apiRootsInput));
    }

    if (!this.role && !this.roleDetail.collection_id) {
      this.roleType = 0;
    } else if (this.role && !this.roleDetail.collection_id) {
      this.roleType = 1;
    } else if (this.role && this.roleDetail.collection_id) {
      this.roleType = 2;
      this.roleDetailPrev = { ...this.roleDetail };
    }

    if (!this.roleDetail.collection_id) {
      this.roleDetail = emptyPrivilege();
      this.roleDetail.can_read = false;
      this.roleDetail.can_write = false;
    }

    if (this.roleType == 2) {
      this.currentCollection = this.getCollectionById(this.roleDetail.collection_id);

      if (this.currentCollection) {
        this.currentRootTitle =
          this.getApiRootDetail(this.roleDetail.api_root)?.apiRoot.title ?? "";
        this.selectApiRoot({
          target: { value: this.getApiRootDetail(this.roleDetail.api_root)?.apiRoot.title ?? "" },
        });
        this.selectCollection({ target: { value: this.currentCollection.id } });
      }
    }

    this.apiRootsCollections.forEach((r) => {
      r.collections.forEach((c) => {
        if (this.collectionsWithRoot.length > 0) {
          if (!this.collectionsWithRoot.find((cwr) => cwr.id === c.id)) {
            this.collectionsWithRoot.push(c);
          }
        } else {
          this.collectionsWithRoot.push(c);
        }
      });
    });
  }

  /** Closes the dialog without saving. */
  protected close() {
    this.activeModal.close({ type: "cancel", role: this.role });
  }

  /**
   * Gets the collections that can be selected for the role.
   * @returns The selectable collections.
   */
  private getCollectionsList() {
    if (this.roleType === 0 || this.roleType === 1) {
      return this.collectionsWithRoot.filter(
        (c) => !this.roleDetails.privileges.some((p) => p.collection_id === c.id),
      );
    }

    return this.collectionsWithRoot;
  }

  /**
   * Gets the collections of the selected API root that can be selected for the role.
   * @returns The selectable collections.
   */
  protected getCollectionsListFromRoot() {
    if (this.rootsToSave && this.rootsToSave.length > 0) {
      const root = this.apiRootsCollections.find((r) => r.fragment === this.rootsToSave[0]);

      if (root) {
        if (this.roleType === 0 || this.roleType === 2 || !("privileges" in this.roleDetails)) {
          return root.collections;
        }

        return root.collections.filter(
          (c) => !this.roleDetails.privileges.some((p) => p.collection_id === c.id),
        );
      }

      return [];
    }

    return this.collections;
  }

  /**
   * Finds an API root by its fragment.
   * @param fragment Fragment of the API root.
   * @returns The matching API root, or undefined when there is none.
   */
  private getApiRootDetail(fragment: string) {
    return this.apiRoots.find((r) => r.fragment === fragment);
  }

  /**
   * Adds a role to the readers or writers of a collection.
   * @param rootOfCollection Fragment of the API root the collection is assigned to.
   * @param cId Id of the collection.
   * @param role Role to add.
   * @param roleType List to update: `readers` or `writers`.
   */
  private addRoleToCollection(
    rootOfCollection: string,
    cId: string,
    role: string,
    roleType: "readers" | "writers",
  ) {
    const rw = this.findCollectionRoles(rootOfCollection, cId);
    if (!rw) return;

    if (roleType === "readers") {
      this.pushReaders(rw, role);
    }

    if (roleType === "writers") {
      this.pushWriters(rw, role);
    }
  }

  /**
   * Finds the readers and writers of a collection in an API root.
   * @param fragment Fragment of the API root.
   * @param cId Id of the collection.
   * @returns The readers and writers of the collection, or undefined when the collection is not
   *   assigned to the API root.
   */
  private findCollectionRoles(fragment: string, cId: string): CollectionRoles | undefined {
    const root = this.apiRoots.find((r) => r.fragment === fragment);
    return root?.rws?.find((rw) => rw.cId === cId);
  }

  /**
   * Adds a role to the readers of a collection, unless it is already one.
   * @param rw Readers and writers of the collection.
   * @param role Role to add.
   * @returns The updated readers and writers.
   */
  private pushReaders(rw: CollectionRoles, role: string) {
    if (rw.readers && rw.readers.length > 0) {
      if (!rw.readers.some((r) => r === role)) {
        rw.readers.push(role);
      }
    } else {
      rw["readers"] = [role];
    }

    return rw;
  }

  /**
   * Adds a role to the writers of a collection, unless it is already one.
   * @param rw Readers and writers of the collection.
   * @param role Role to add.
   * @returns The updated readers and writers.
   */
  private pushWriters(rw: CollectionRoles, role: string) {
    if (rw.writers && rw.writers.length > 0) {
      if (!rw.writers.some((r) => r === role)) {
        rw.writers.push(role);
      }
    } else {
      rw["writers"] = [role];
    }

    return rw;
  }

  /**
   * Removes a role from the readers or writers of a collection.
   * @param rootOfCollection Fragment of the API root the collection is assigned to.
   * @param cId Id of the collection.
   * @param role Role to remove.
   * @param roleType List to update: `readers` or `writers`.
   */
  private removeRoleFromCollection(
    rootOfCollection: string,
    cId: string,
    role: string,
    roleType: "readers" | "writers",
  ) {
    const rw = this.findCollectionRoles(rootOfCollection, cId);
    if (!rw) return;

    if (roleType === "readers") {
      if (rw.readers && rw.readers.length > 0) {
        const index = rw.readers.findIndex((r) => r === role);
        if (index !== -1) {
          rw.readers.splice(index, 1);
        }
      }
    }

    if (roleType === "writers") {
      if (rw.writers && rw.writers.length > 0) {
        const index = rw.writers.findIndex((r) => r === role);
        if (index !== -1) {
          rw.writers.splice(index, 1);
        }
      }
    }
  }

  /** Saves the permission of the role and closes the dialog. */
  protected async save() {
    // Without this check an unassigned collection would post the root unchanged and report success.
    const unassigned = this.rootsToSave.some(
      (fragment, i) => !this.findCollectionRoles(fragment, this.collectionsToSave[i]),
    );
    if (unassigned) {
      this.handleError(null, "The selected collection is not assigned to the selected API root.");
      return;
    }

    if (this.roleType == 0 || this.roleType == 1 || this.roleType == 2) {
      if (this.roleDetail.can_read) {
        this.rootsToSave.forEach((r, i) => {
          this.addRoleToCollection(r, this.collectionsToSave[i], this.role, "readers");
        });
      }

      if (this.roleDetail.can_write) {
        this.rootsToSave.forEach((r, i) => {
          this.addRoleToCollection(r, this.collectionsToSave[i], this.role, "writers");
        });
      }

      // For Edit Role readers
      if (
        this.roleDetailPrev &&
        this.roleDetail &&
        this.roleDetailPrev.can_read &&
        !this.roleDetail.can_read
      ) {
        this.rootsToSave.forEach((r, i) => {
          this.removeRoleFromCollection(r, this.collectionsToSave[i], this.role, "readers");
        });
      }

      // For Edit Role writers
      if (
        this.roleDetailPrev &&
        this.roleDetail &&
        this.roleDetailPrev.can_write &&
        !this.roleDetail.can_write
      ) {
        this.rootsToSave.forEach((r, i) => {
          this.removeRoleFromCollection(r, this.collectionsToSave[i], this.role, "writers");
        });
      }
    }

    try {
      for (const fragment of this.rootsToSave) {
        const root = this.apiRoots.find((item) => item.fragment === fragment);
        if (!root) throw new Error(`Unknown API root: ${fragment}`);

        const apiRoot = { fragment: root.fragment, apiRoot: root.apiRoot, rws: root.rws };
        await this.adminService.postApiRoot(apiRoot, false);
      }
      this.activeModal.close({ type: "save", role: this.role, roleDetail: this.roleDetail });
    } catch (error) {
      this.handleError(error, "Please check role parameters.");
    }
  }

  /**
   * Displays an error message in the dialog.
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

  /**
   * Finds a collection by its id.
   * @param cId Id of the collection.
   * @returns The matching collection, or undefined when there is none.
   */
  protected getCollectionById(cId: string) {
    return this.collections.find((c) => c.id === cId);
  }

  /**
   * Selects the collection chosen in the dropdown.
   * @param event Selection event that carries the id of the collection.
   */
  protected selectCollection(event: ValueChangeEvent) {
    if (inputValue(event)) {
      // Collections are picked by id: titles are not unique, even within one API root.
      this.currentCollection = this.getCollectionById(inputValue(event));

      if (this.currentCollection) {
        this.currentCollectionId = this.currentCollection.id;

        this.collectionsToSave = [];
        this.collectionsToSave.push(this.currentCollection.id);

        this.collectionPerRolePermission.can_read = this.currentCollection.can_read ?? false;
        this.collectionPerRolePermission.can_write = this.currentCollection.can_write ?? false;
      }
    }
  }

  /**
   * Gets the label of a collection in the dropdown.
   * @param collection Collection to label.
   * @param listed Collections listed in the dropdown.
   * @returns The title of the collection, followed by its id when another listed collection has the
   *   same title.
   */
  protected collectionLabel(collection: AdminCollection, listed: AdminCollection[]) {
    const duplicated = listed.some((c) => c.id !== collection.id && c.title === collection.title);
    return duplicated ? `${collection.title} (${collection.id})` : collection.title;
  }

  /**
   * Selects the API root chosen in the dropdown.
   * @param event Selection event that carries the title of the API root.
   */
  protected selectApiRoot(event: ValueChangeEvent) {
    if (inputValue(event)) {
      const root = this.apiRoots.find((r) => r.apiRoot.title === inputValue(event));

      if (root) {
        this.currentRootTitle = root.apiRoot.title;

        if (this.roleType === 0 || this.roleType === 1) {
          this.currentCollectionId = "";
          this.collectionsToSave = [];
        }

        this.rootsToSave = [];
        this.rootsToSave.push(root.fragment);
      }
    }
  }

  /**
   * Replaces the spaces of the role name with hyphens.
   * @param _event Focus event of the role name field.
   */
  protected onFocusOutGroup(_event: Event) {
    this.role = this.role.split(" ").join("-");
  }

  /**
   * Checks whether saving is disabled.
   * @returns True when the role name, the API root, the collection or the access is missing.
   */
  protected disableSave() {
    if (
      !this.role ||
      !this.currentRootTitle ||
      !this.currentCollectionId ||
      ((this.roleType === 0 || this.roleType === 1) &&
        !this.roleDetail.can_read &&
        !this.roleDetail.can_write)
    ) {
      return true;
    }
    return false;
  }
}
