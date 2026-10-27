import { toApiError } from "../types/api";
import {
  AdminCollection,
  AdminRoot,
  RootCollections,
  AdminUser,
  RoleDetails,
  RolePrivilege,
  ValueChangeEvent,
  inputValue,
} from "../types/admin";
import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import {
  faList,
  faTrash,
  faTrashAlt,
  faPlusSquare,
  faAngleDown,
  faAngleUp,
  faPlus,
  faPlusCircle,
  faAngleDoubleRight,
  faUser,
  faUserFriends,
  faServer,
  faBook,
  faStopCircle,
  faSync,
  faCaretDown,
  faCaretUp,
} from "@fortawesome/free-solid-svg-icons";
import { EnvService } from "../env-service/env.service";
import { MessageDialogComponent } from "../dialogs/message-dialog/message-dialog.component";
import { StixService } from "@app/stix-service.service";
import { AdminRoleComponent } from "../admin-role/admin-role.component";
import { AnnouncementService } from "../announcement-service/announcement-service.service";
import { UserCertComponent } from "../user-cert/user-cert.component";
import { AdminService } from "../admin-service/admin.service";
import { TaxiiService } from "@app/taxii-service/taxii.service";

type RemovalRequest =
  | [type: "collection", object: AdminCollection]
  | [type: "user", object: AdminUser]
  | [type: "api-root", object: AdminRoot]
  | [type: "role-collection", object: RolePrivilege]
  | [type: "role", object: string];
type AdminBackEvent =
  | { type: "save-user"; data: AdminUser }
  | { type: "save-api-root" | "save-collection" | "cancel" };

@Component({
  selector: "app-admin-main",
  templateUrl: "./admin-main.component.html",
  styleUrls: ["./admin-main.component.css", "../bundle/bundle.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AdminMainComponent implements OnInit {
  protected collections: AdminCollection[] = [];
  protected collectionsShown: AdminCollection[] = [];
  protected users: AdminUser[] = [];
  protected apiRoots: any = [];
  protected apiRootsCollections: RootCollections[] = [];
  protected activeTab: string;
  protected roles: string[] = [];
  protected roleDetails: RoleDetails = { privileges: [] };

  private init = false;

  protected readonly faList = faList;
  protected readonly faTrash = faTrash;
  protected readonly faTrashAlt = faTrashAlt;
  protected readonly faPlusSquare = faPlusSquare;
  protected readonly faAngleUp = faAngleUp;
  protected readonly faAngleDown = faAngleDown;
  protected readonly faPlus = faPlus;
  protected readonly faPlusCircle = faPlusCircle;
  protected readonly faRight = faAngleDoubleRight;
  protected readonly faUser = faUser;
  protected readonly faUserFriends = faUserFriends;
  protected readonly faServer = faServer;
  protected readonly faBook = faBook;
  protected readonly faStop = faStopCircle;
  protected readonly faSync = faSync;
  protected readonly faCaretDown = faCaretDown;
  protected readonly faCaretUp = faCaretUp;

  protected currentCollection: Partial<AdminCollection> | null = null;
  protected currentApiRoot: Partial<AdminRoot> | null = null;
  protected selectedApiRoot = "";
  protected currentRole: string | null = null;
  protected errorMessages: string[] = [];
  private modalRef: any;
  protected unassignedCollection: string;

  protected sortKey = "";
  protected unsortedTable = {
    collections: [] as AdminCollection[],
    apiRoots: [] as AdminRoot[],
    users: [] as AdminUser[],
    roles: [] as RolePrivilege[],
  };

  protected autoConfirm = false;
  protected expandSidebar = false;

  protected roleExpanded = false;

  constructor(
    private modalService: NgbModal,
    private stixService: StixService,
    private announcementService: AnnouncementService,
    private readonly envService: EnvService,
    protected readonly adminService: AdminService,
    private readonly taxiiService: TaxiiService,
  ) {
    this.activeTab = "apiRoots";

    this.unassignedCollection = "<UNASSIGNED COLLECTION>";
  }

  public ngOnInit() {
    this.getCollections();

    this.getUsers();

    this.getApiRoots();

    this.getRoles();
  }

  protected sort(col: string, table: string) {
    if (this.exitSort(table)) return;

    if (!this.sortKey) this.setUnsortedTable(table);

    if (this.sortKey === "") {
      this.sortDes(col, table);
    } else {
      let keyArr = this.sortKey.split("-");
      if (col === keyArr[0] && keyArr[1] === "des") {
        this.sortAsc(col, table);
      } else if (col === keyArr[0] && keyArr[1] === "asc") {
        this.unsort(table);
      } else {
        this.sortDes(col, table);
      }
    }
  }

  private exitSort(table: string) {
    if (table === "collections" && this.collectionsShown.length === 0) return true;
    if (table === "api-roots" && this.apiRoots.length === 0) return true;
    if (table === "users" && this.users.length === 0) return true;
    if (table === "roles" && this.roleDetails.privileges?.length === 0) return true;

    return false;
  }

  private setUnsortedTable(_table: string) {
    this.sortKey = "";
    this.unsortedTable = {
      collections: [...this.collectionsShown],
      apiRoots: [...this.apiRoots],
      users: [...this.users],
      roles: [...this.roleDetails.privileges],
    };
  }

  private sortDes(col: string, table: string) {
    if (table === "collections")
      this.collectionsShown = this.sortResultsDes(col, this.collectionsShown, table);
    if (table === "api-roots") this.apiRoots = this.sortResultsDes(col, this.apiRoots, table);
    if (table === "users") this.users = this.sortResultsDes(col, this.users, table);
    if (table === "roles")
      this.roleDetails.privileges = this.sortResultsDes(col, this.roleDetails.privileges, table);

    this.sortKey = `${col}-des`;
  }

  private sortAsc(col: string, table: string) {
    if (table === "collections")
      this.collectionsShown = this.sortResultsAsc(col, this.collectionsShown, table);
    if (table === "api-roots") this.apiRoots = this.sortResultsAsc(col, this.apiRoots, table);
    if (table === "users") this.users = this.sortResultsAsc(col, this.users, table);
    if (table === "roles")
      this.roleDetails.privileges = this.sortResultsAsc(col, this.roleDetails.privileges, table);

    this.sortKey = `${col}-asc`;
  }

  private unsort(table: string) {
    if (table === "collections") this.collectionsShown = this.unsortedTable.collections;
    if (table === "api-roots") this.apiRoots = this.unsortedTable.apiRoots;
    if (table === "users") this.users = this.unsortedTable.users;
    if (table === "roles") this.roleDetails.privileges = this.unsortedTable.roles;

    this.sortKey = "";
  }

  private compareValues(a: unknown, b: unknown, mode: "asc" | "des") {
    const left = typeof a === "number" ? a : String(a ?? "").toLowerCase();
    const right = typeof b === "number" ? b : String(b ?? "").toLowerCase();
    if (left < right) return mode === "asc" ? 1 : -1;
    if (left > right) return mode === "asc" ? -1 : 1;
    return 0;
  }

  private sortRows<T extends object>(
    col: string,
    rows: T[],
    table: string,
    mode: "asc" | "des",
  ): T[] {
    const value = (row: T): unknown => {
      const nested: unknown =
        table === "api-roots" && col !== "fragment" ? Reflect.get(row, "apiRoot") : row;
      if (!nested || typeof nested !== "object") return "";
      const result: unknown = Reflect.get(nested, col);
      return Array.isArray(result) ? result[0] : result;
    };
    return rows.sort((a, b) => this.compareValues(value(a), value(b), mode));
  }

  private sortResultsDes<T extends object>(col: string, tableArray: T[], table: string): T[] {
    return this.sortRows(col, tableArray, table, "des");
  }

  private sortResultsAsc<T extends object>(col: string, tableArray: T[], table: string): T[] {
    return this.sortRows(col, tableArray, table, "asc");
  }

  private getApiRootsCollectionsIds() {
    const ids: string[] = [];
    this.apiRootsCollections.forEach((ar) => {
      ar.collections.forEach((c) => {
        ids.push(c.id);
      });
    });

    return ids;
  }

  protected getApiRootDetail(fragment: string) {
    return this.apiRoots.find((r: any) => r.fragment === fragment);
  }

  protected onAPIRootChanged(event: ValueChangeEvent | null = null) {
    this.selectedApiRoot = "";
    if (event && inputValue(event)) {
      if (this.collections && inputValue(event) === "--unassigned--") {
        const apiCollectionIds = this.getApiRootsCollectionsIds();
        this.collectionsShown = this.collections.filter(
          (c) => !apiCollectionIds.some((apiC) => apiC === c.id),
        );
      } else {
        this.selectedApiRoot = inputValue(event);
        const apiRootObj = this.apiRootsCollections.find(
          (a) => a.fragment === this.selectedApiRoot,
        );
        if (apiRootObj?.collections) {
          this.collectionsShown = apiRootObj.collections;
        } else {
          this.collectionsShown = [];
        }
      }
    } else {
      this.collectionsShown = [];
    }
  }

  protected onRoleChange(event: ValueChangeEvent | null = null) {
    if (event && inputValue(event)) {
      this.currentRole = inputValue(event);
      this.adminService.getAdminRole(this.currentRole).then((resp: any) => {
        this.roleDetails = resp;
      });
    } else {
      this.roleDetails = { privileges: [] };
    }
  }

  protected getRoles() {
    this.adminService.getAdminRoles().then((resp: any) => {
      this.roles = resp;
    });
  }

  protected getCollections() {
    this.sortKey = "";

    this.adminService.getAdminCollections().then((resp: any) => {
      this.collections = resp;
    });
  }

  protected getUsers() {
    this.sortKey = "";

    this.adminService
      .getAllUsers()
      .then((res) => {
        console.info(res);
        this.users = res;
      })
      .catch((err) => {
        this.announcementService.show(
          `Error while retrieving users`,
          `Error occurred while retrieving users. ${err.message ? err.message : JSON.stringify(err)}`,
          "error",
          false,
        );
        this.users = [];
      });
  }

  protected getApiRoots() {
    this.sortKey = "";

    this.adminService.getAdminApiRoots().then((resp: any) => {
      this.apiRoots = resp;

      this.apiRootsCollections = [];
      this.getCollectionsList();
    });
  }

  protected getCollectionsList() {
    this.apiRoots.forEach((apiRoot: any) => {
      this.adminService.getAdminApiRootDetails(apiRoot.fragment).then((resp: any) => {
        if (resp.collections) {
          const apiRootObj: RootCollections = {
            fragment: apiRoot.fragment,
            collections: resp.collections,
          };
          apiRootObj.collections.sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""));
          this.apiRootsCollections.push(apiRootObj);
        } else {
          const apiRootObj: RootCollections = {
            fragment: apiRoot.fragment,
            collections: [],
          };
          this.apiRootsCollections.push(apiRootObj);
        }

        this.getCollections();
      });
    });
  }

  protected getCollectionInAPIRoot(apiRootName: string | undefined): RootCollections | null;
  protected getCollectionInAPIRoot(
    apiRootName: string | undefined,
    cid: string,
  ): AdminCollection | undefined;
  protected getCollectionInAPIRoot(
    apiRootName: string | undefined,
    cid?: string,
  ): RootCollections | AdminCollection | null | undefined {
    const root = this.apiRootsCollections.find((item) => item.fragment === apiRootName);
    return cid ? root?.collections.find((item) => item.id === cid) : (root ?? null);
  }

  protected addCollection() {
    this.currentCollection = {};
  }
  protected editCollection(collection: AdminCollection) {
    this.currentCollection = collection;
  }

  protected getCollectionPerRolePermission(roleDetail: RolePrivilege, type: string): boolean {
    const collection = this.collections.find((item) => item.id === roleDetail.collection_id);
    return type === "read"
      ? !!(collection?.can_read && roleDetail.can_read)
      : !!(collection?.can_write && roleDetail.can_write);
  }

  protected editRole(roleName: string | null = null, roleDetail: RolePrivilege | null = null) {
    this.modalRef = this.modalService.open(AdminRoleComponent);
    this.modalRef.componentInstance.roleDetail = JSON.parse(JSON.stringify(roleDetail));
    this.modalRef.componentInstance.roleDetails = this.roleDetails;
    this.modalRef.componentInstance.role = roleName;
    this.modalRef.componentInstance.collections = this.collections;
    this.modalRef.componentInstance.apiRoots = this.apiRoots;
    this.modalRef.componentInstance.apiRootsCollections = this.apiRootsCollections;

    this.modalRef.result.then((resp: { type: string; role: string; roleDetail: RolePrivilege }) => {
      switch (resp.type) {
        case "save": {
          setTimeout(() => {
            if (
              this.roleDetails?.privileges?.length === 1 &&
              !resp.roleDetail.can_read &&
              !resp.roleDetail.can_write
            ) {
              this.getRoles();
              this.onRoleChange({ target: { value: "" } });
              this.currentRole = null;
              this.roleDetails = { privileges: [] };
            } else {
              this.onRoleChange({ target: { value: roleName ?? "" } });
            }
          }, 1000);
          break;
        }
        case "cancel": {
          break;
        }
        default:
          break;
      }
    });
  }

  protected newRole() {
    this.modalRef = this.modalService.open(AdminRoleComponent);
    this.modalRef.componentInstance.roleDetails = this.roleDetails;
    this.modalRef.componentInstance.collections = this.collections;
    this.modalRef.componentInstance.apiRoots = this.apiRoots;
    this.modalRef.componentInstance.apiRootsCollections = this.apiRootsCollections;

    this.modalRef.result.then((resp: { type: string; role: string; roleDetail: RolePrivilege }) => {
      switch (resp.type) {
        case "save": {
          setTimeout(() => {
            this.getRoles();
            this.onRoleChange({ target: { value: resp.role } });
          }, 1000);
          break;
        }
        case "cancel": {
          break;
        }
        default:
          break;
      }
    });
  }

  protected addCollectionToRole() {
    this.editRole(this.currentRole);
  }

  protected addApiRoot() {
    this.currentApiRoot = {};
  }

  protected editApiRoot(apiRoot: AdminRoot) {
    this.currentApiRoot = apiRoot;
  }

  protected backToMain(event: AdminBackEvent) {
    switch (event.type) {
      case "save-collection": {
        this.onAPIRootChanged();
        this.collectionsShown = [];

        setTimeout(() => {
          this.getApiRoots();
        }, 1000);
        break;
      }
      case "save-user": {
        const index = this.users.findIndex((c) => c.user === event.data.user);
        if (index !== -1) {
          this.users[index] = event.data;
        } else {
          this.users.push(event.data);
        }
        this.activeTab = "users";
        this.adminService.currentUser = null;
        break;
      }
      case "save-api-root": {
        setTimeout(() => {
          this.getApiRoots();
        }, 1000);
        break;
      }
      default: {
        this.collectionsShown = [];
        this.resetCurrentSelections();
        this.getApiRoots();

        setTimeout(() => {
          this.onAPIRootChanged();
        }, 1000);
      }
    }

    this.currentCollection = null;
    this.adminService.currentUser = null;
    this.currentApiRoot = null;
  }

  protected resetCurrentSelections() {
    this.currentCollection = null;
    this.adminService.currentUser = null;
    this.currentApiRoot = null;
  }

  protected setTab(tab: string) {
    this.sortKey = "";

    this.envService.checkAuth("/admin");

    switch (tab) {
      case "users": {
        this.activeTab = "users";
        this.getUsers();
        break;
      }
      case "apiRoots": {
        this.activeTab = "apiRoots";
        this.getApiRoots();
        break;
      }
      case "roles": {
        this.activeTab = "roles";
        this.currentRole = null;
        this.onRoleChange(null);
        this.getRoles();
        break;
      }
      case "groups": {
        this.activeTab = "groups";
        break;
      }
      case "taxii-settings": {
        this.activeTab = "taxii-settings";
        break;
      }
      case "taxii-sync": {
        this.activeTab = "taxii-sync";
        break;
      }
      default: {
        this.activeTab = "collections";
        this.onAPIRootChanged();
      }
    }
    this.resetCurrentSelections();
  }

  protected removeRoleFromCollection(
    rootOfCollection: string,
    cId: string,
    role: string | null,
    roleType: "readers" | "writers",
  ) {
    const root = this.apiRoots.find((r: any) => r.fragment === rootOfCollection);
    const rw = root?.rws.find((item: any) => item.cId === cId);
    if (!rw || !role) return;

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

  protected removeRole() {
    if (this.currentRole) this.removeObject("role", this.currentRole);
  }

  protected removeObject(...request: RemovalRequest) {
    const [type, object] = request;
    this.errorMessages = [];
    let messageData = {};

    this.modalRef = this.modalService.open(MessageDialogComponent);

    switch (type) {
      case "collection": {
        messageData = {
          title: "Remove Collection",
          message:
            "Please confirm you would like to remove collection: <strong>" +
            object.title +
            "</strong>.",
        };
        break;
      }
      case "user": {
        messageData = {
          title: "Remove User",
          message:
            "Please confirm you would like to remove user: <strong>" + object.user + "</strong>.",
        };
        break;
      }
      case "api-root": {
        messageData = {
          title: "Remove API Root",
          message:
            "Please confirm you would like to remove api root: <strong>" +
            object.fragment +
            "</strong>.",
        };
        break;
      }
      case "role-collection": {
        messageData = {
          title: "Remove Role",
          message:
            "Please confirm you would like to remove group <strong>" +
            this.currentRole +
            "</strong> from collection <strong>" +
            (this.getCollectionById(object.collection_id)?.title ?? object.collection_id) +
            "</strong> in root <strong>" +
            object.api_root +
            "</strong>.",
          autoConfirm: this.autoConfirm,
        };
        break;
      }
      case "role": {
        messageData = {
          title: "Remove Role",
          message:
            "Please confirm you would like to remove group: <strong>" + object + "</strong>.",
        };
        break;
      }
    }

    this.modalRef.componentInstance.messageObj = messageData;
    this.modalRef.result.then((resp: string) => {
      if (resp !== "confirm") return;

      switch (type) {
        case "collection": {
          this.adminService
            .deleteCollection(object.id)
            .then((resp: any) => {
              let index = this.findIndex(this.collections, "id", resp);
              this.collections.splice(index, 1);

              index = this.findIndex(this.collectionsShown, "id", resp);
              this.collectionsShown.splice(index, 1);
            })
            .catch((err: any) => {
              this.handleError(err, "Please check Collection assignment to API Root.");
            });
          break;
        }
        case "user": {
          this.adminService
            .deleteUser(object.user)
            .then((resp: any) => {
              let index = this.findIndex(this.users, "user", resp);
              this.users.splice(index, 1);
            })
            .catch((err: any) => {
              this.handleError(err, "Please check Collection assignment to API Root.");
            });
          break;
        }
        case "api-root": {
          this.adminService
            .deleteApiRoot(object.fragment)
            .then((resp: any) => {
              let index = this.findIndex(this.apiRoots, "fragment", resp);
              this.apiRoots.splice(index, 1);
            })
            .catch((err: any) => {
              this.handleError(err, "Please check Collection assignment to API Root.");
            });
          break;
        }
        case "role": {
          this.currentRole = null;
          this.adminService
            .deleteRole(object)
            .then((resp: any) => {
              this.updateRoles2();
              return resp;
            })
            .catch((err: any) => {
              this.handleError(err, "Please check Collection assignment to API Root.");
            });
          break;
        }
        case "role-collection": {
          this.removeRoleFromCollection(
            object.api_root,
            object.collection_id,
            this.currentRole,
            "readers",
          );
          this.removeRoleFromCollection(
            object.api_root,
            object.collection_id,
            this.currentRole,
            "writers",
          );

          const fullRoot = this.apiRoots.find((r: any) => r.fragment === object.api_root);
          if (!fullRoot) return;

          let payload = {
            fragment: fullRoot.fragment,
            apiRoot: fullRoot.apiRoot,
            rws: fullRoot.rws,
          };

          this.adminService
            .postApiRoot(payload, false)
            .then((results: any) => {
              console.info(results);
              this.updateRoles();
            })
            .catch((err: any) => {
              this.handleError(err, "Delete failed. Please check role parameters.");
            });

          break;
        }
      }
    });
  }

  private findIndex<T extends object>(target: T[], field: string, resp: { body: object | null }) {
    return target.findIndex(
      (x) => resp !== null && Reflect.get(x, field) === Reflect.get(resp, field),
    );
  }

  private updateRoles() {
    this.getRoles();
    setTimeout(() => {
      if (this.roleDetails?.privileges?.length === 1) {
        this.getRoles();
        this.onRoleChange({ target: { value: "" } });
        this.currentRole = null;
        this.roleDetails = { privileges: [] };
      } else {
        this.onRoleChange({ target: { value: this.currentRole ?? "" } });
      }
    }, 1000);
  }

  private updateRoles2() {
    setTimeout(() => {
      this.getRoles();
      if (this.roles && this.roles.length > 0) {
        this.onRoleChange({ target: { value: "" } });
        this.roleDetails = { privileges: [] };
      }
    }, 1000);
  }

  protected removeCollection(collection: AdminCollection) {
    this.errorMessages = [];

    this.modalRef = this.modalService.open(MessageDialogComponent);

    const messageData = {
      title: "Remove Collection",
      message: "Please confirm you would like to remove collection: " + collection.title,
    };
    this.modalRef.componentInstance.messageObj = messageData;

    this.modalRef.result.then((resp: string) => {
      if (resp === "confirm") {
        this.adminService
          .deleteCollection(collection.id)
          .then((resp: any) => {
            if (resp.status >= 400) {
              this.errorMessages.push(resp.statusText);
            } else {
              this.getCollections();
            }
          })
          .catch((err: any) => {
            this.handleError(err, "Please check Collection assignment to API Root.");
          });
      }
    });
  }

  protected handleError(error: unknown, defaultMsg = "") {
    const err = toApiError(error);
    if (err.status >= 400 && err.description) {
      this.announcementService.show("Error", err.description, "error", false);
    } else {
      this.announcementService.show("Error", defaultMsg, "error", false);
    }
  }

  protected getCollectionById(cId: string) {
    return this.collections.find((c) => c.id === cId);
  }

  protected enableSidebar() {
    this.expandSidebar = true;
  }

  protected disableSidebar() {
    this.expandSidebar = false;
  }

  protected uploadCert() {
    this.modalService.open(UserCertComponent);
  }

  protected clickRoles(event: Event) {
    event.stopPropagation();

    if (!this.expandSidebar) {
      this.expandSidebar = true;
      this.roleExpanded = true;
    } else {
      this.roleExpanded = !this.roleExpanded;
    }
  }
}
