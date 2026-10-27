import { firstValueFrom } from "rxjs";
import { toApiError } from "../types/api";
import {
  AdminCollection,
  AdminRoot,
  RootCollections,
  CollectionRoles,
  RoleDetails,
  RolePrivilege,
  ValueChangeEvent,
  inputValue,
  emptyPrivilege,
} from "../types/admin";
import { Component, OnInit, Input, ChangeDetectionStrategy } from "@angular/core";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { StixService } from "@app/stix-service.service";
import { faBan, faSave } from "@fortawesome/free-solid-svg-icons";
import { EnvService } from "../env-service/env.service";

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

  faBan = faBan;
  faSave = faSave;

  currentCollection: AdminCollection | undefined;
  currentCollectionTitle = "";
  currentRoot: AdminRoot | null = null;
  currentRootTitle = "";
  roleDetailPrev: RolePrivilege | null = null;
  currentCollectionPrev: AdminCollection | null = null;
  errorMessages: string[] = [];
  roleType = 0; // 0: new role, 1: new collection 2: edit role
  collectionsWithRoot: AdminCollection[] = [];
  roleDetail: RolePrivilege = emptyPrivilege();
  apiRoots: AdminRoot[] = [];

  rootsToSave: string[] = [];
  collectionsToSave: string[] = [];

  collectionPerRolePermission = {
    can_read: true,
    can_write: true,
  };

  private httpHeaders = new HttpHeaders();

  constructor(
    public activeModal: NgbActiveModal,
    private readonly httpClient: HttpClient,
    public stixService: StixService,
    private readonly envService: EnvService,
  ) {}

  ngOnInit(): void {
    this.httpHeaders = new HttpHeaders()
      .set("Accept", "application/taxii+json;version=2.1")
      .set("Content-Type", `application/taxii+json;version=2.1`);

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
        this.currentCollectionTitle = this.currentCollection.title ?? "";

        this.selectApiRoot({
          target: { value: this.getApiRootDetail(this.roleDetail.api_root)?.apiRoot.title ?? "" },
        });
        this.selectCollection({ target: { value: this.currentCollectionTitle } });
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

  close() {
    this.activeModal.close({ type: "cancel", role: this.role });
  }

  getCollectionsList() {
    if (this.roleType === 0 || this.roleType === 1) {
      return this.collectionsWithRoot.filter(
        (c) => !this.roleDetails.privileges.some((p) => p.collection_id === c.id),
      );
    }

    return this.collectionsWithRoot;
  }

  getCollectionsListFromRoot() {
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

  getApiRootDetail(fragment: string) {
    return this.apiRoots.find((r: any) => r.fragment === fragment);
  }

  addRoleToCollection(
    rootOfCollection: string,
    cId: string,
    role: string,
    roleType: "readers" | "writers",
  ) {
    const root: any = this.apiRoots.find((r: any) => r.fragment === rootOfCollection);
    const rw = root?.rws.find((r: any) => r.cId === cId);
    if (!rw) return;

    if (roleType === "readers") {
      this.pushReaders(rw, role);
    }

    if (roleType === "writers") {
      this.pushWriters(rw, role);
    }
  }

  pushReaders(rw: CollectionRoles, role: string) {
    if (rw.readers && rw.readers.length > 0) {
      if (!rw.readers.some((r: any) => r === role)) {
        rw.readers.push(role);
      }
    } else {
      rw["readers"] = [role];
    }

    return rw;
  }

  pushWriters(rw: CollectionRoles, role: string) {
    if (rw.writers && rw.writers.length > 0) {
      if (!rw.writers.some((r: any) => r === role)) {
        rw.writers.push(role);
      }
    } else {
      rw["writers"] = [role];
    }

    return rw;
  }

  removeRoleFromCollection(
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

  async save() {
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
      const header = await this.stixService.getCertHeader(this.httpHeaders);
      for (const fragment of this.rootsToSave) {
        const root = this.apiRoots.find((item) => item.fragment === fragment);
        if (!root) throw new Error(`Unknown API root: ${fragment}`);
        await this.postToRoot(
          this.stixService.getBaseURLs().baseAdminURL + "api-root",
          { fragment: root.fragment, apiRoot: root.apiRoot, rws: root.rws },
          header,
        );
      }
      this.activeModal.close({ type: "save", role: this.role, roleDetail: this.roleDetail });
    } catch (error) {
      this.handleError(error, "Please check role parameters.");
    }
  }

  postToRoot(url: string, payload: AdminRoot, header: HttpHeaders) {
    return firstValueFrom(this.httpClient.post<unknown>(url, payload, { headers: header }));
  }

  handleError(error: unknown, defaultMsg = "") {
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

  getCollectionById(cId: string) {
    return this.collections.find((c) => c.id === cId);
  }

  selectCollection(event: ValueChangeEvent) {
    if (inputValue(event)) {
      const collection = this.collections.find((c) => c.title === inputValue(event));

      if (collection) {
        this.currentCollection = this.getCollectionById(collection.id);

        if (this.currentCollection) {
          this.currentCollectionTitle = this.currentCollection.title ?? "";

          this.collectionsToSave = [];
          this.collectionsToSave.push(this.currentCollection.id);

          this.collectionPerRolePermission.can_read = this.currentCollection.can_read ?? false;
          this.collectionPerRolePermission.can_write = this.currentCollection.can_write ?? false;
        }
      }
    }
  }

  selectApiRoot(event: ValueChangeEvent) {
    if (inputValue(event)) {
      const root = this.apiRoots.find((r: any) => r.apiRoot.title === inputValue(event));

      if (root) {
        this.currentRootTitle = root.apiRoot.title;

        if (this.roleType === 0 || this.roleType === 1) {
          this.currentCollectionTitle = "";
        }

        this.rootsToSave = [];
        this.rootsToSave.push(root.fragment);
      }
    }
  }

  onFocusOutGroup(_event: Event) {
    this.role = this.role.split(" ").join("-");
  }

  disableSave() {
    if (
      !this.role ||
      !this.currentRootTitle ||
      !this.currentCollectionTitle ||
      ((this.roleType === 0 || this.roleType === 1) &&
        !this.roleDetail.can_read &&
        !this.roleDetail.can_write)
    ) {
      return true;
    }
    return false;
  }
}
