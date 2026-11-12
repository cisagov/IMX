import { serverErrorMessage, toApiError } from "../types/api";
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
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";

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
  protected roleType = 0; // 0: new role, 1: new collection 2: edit role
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
    private readonly announcementService: AnnouncementService,
  ) {}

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

    this.apiRootsCollections.forEach((r: any) => {
      r.collections.forEach((c: any) => {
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

  protected close() {
    this.activeModal.close({ type: "cancel", role: this.role });
  }

  private getCollectionsList() {
    if (this.roleType === 0 || this.roleType === 1) {
      return this.collectionsWithRoot.filter(
        (c) => !this.roleDetails.privileges.some((p) => p.collection_id === c.id),
      );
    }

    return this.collectionsWithRoot;
  }

  protected getCollectionsListFromRoot() {
    if (this.rootsToSave && this.rootsToSave.length > 0) {
      const root = this.apiRootsCollections.find((r: any) => r.fragment === this.rootsToSave[0]);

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

  private getApiRootDetail(fragment: string) {
    return this.apiRoots.find((r: any) => r.fragment === fragment);
  }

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

  private findCollectionRoles(fragment: string, cId: string): CollectionRoles | undefined {
    const root = this.apiRoots.find((r) => r.fragment === fragment);
    return root?.rws?.find((rw) => rw.cId === cId);
  }

  private pushReaders(rw: CollectionRoles, role: string) {
    if (rw.readers && rw.readers.length > 0) {
      if (!rw.readers.some((r: any) => r === role)) {
        rw.readers.push(role);
      }
    } else {
      rw["readers"] = [role];
    }

    return rw;
  }

  private pushWriters(rw: CollectionRoles, role: string) {
    if (rw.writers && rw.writers.length > 0) {
      if (!rw.writers.some((r: any) => r === role)) {
        rw.writers.push(role);
      }
    } else {
      rw["writers"] = [role];
    }

    return rw;
  }

  private removeRoleFromCollection(
    rootOfCollection: string,
    cId: string,
    role: string,
    roleType: "readers" | "writers",
  ) {
    const root: any = this.apiRoots.find((r: any) => r.fragment === rootOfCollection);
    const rw = root?.rws.find((r: any) => r.cId === cId);
    if (!rw) return;

    if (roleType === "readers") {
      if (rw.readers && rw.readers.length > 0) {
        const index = rw.readers.findIndex((r: any) => r === role);
        if (index !== -1) {
          rw.readers.splice(index, 1);
        }
      }
    }

    if (roleType === "writers") {
      if (rw.writers && rw.writers.length > 0) {
        const index = rw.writers.findIndex((r: any) => r === role);
        if (index !== -1) {
          rw.writers.splice(index, 1);
        }
      }
    }
  }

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
      if (this.roleType === 0) await this.addRoleToOidcProvider();
      this.activeModal.close({ type: "save", role: this.role, roleDetail: this.roleDetail });
    } catch (error) {
      this.handleError(error, "Please check role parameters.");
    }
  }

  /**
   * A new role is also added to the OIDC provider as a realm role. The TAXII server has already
   * saved the role by this point, so a failure here is reported without undoing the save.
   */
  private async addRoleToOidcProvider() {
    try {
      await this.adminService.postSsoRole(this.role);
    } catch (error) {
      this.announcementService.show(
        "Role not added to OIDC provider",
        `Role ${this.role} was saved to the TAXII server, but could not be added to the OIDC provider. ${serverErrorMessage(error) ?? toApiError(error).message}`,
        "error",
        false,
      );
    }
  }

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

  protected getCollectionById(cId: string) {
    return this.collections.find((c) => c.id === cId);
  }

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

  /** The title, plus the id when another collection in the list has the same title. */
  protected collectionLabel(collection: AdminCollection, listed: AdminCollection[]) {
    const duplicated = listed.some((c) => c.id !== collection.id && c.title === collection.title);
    return duplicated ? `${collection.title} (${collection.id})` : collection.title;
  }

  protected selectApiRoot(event: ValueChangeEvent) {
    if (inputValue(event)) {
      const root = this.apiRoots.find((r: any) => r.apiRoot.title === inputValue(event));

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

  protected onFocusOutGroup(_event: Event) {
    this.role = this.role.split(" ").join("-");
  }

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
