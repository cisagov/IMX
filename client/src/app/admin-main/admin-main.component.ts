import { toApiError } from "../types/api";
import {
  AdminCollection,
  AdminRoot,
  RootCollections,
  AdminUser,
  RoleDetails,
  RolePrivilege,
  ValueChangeEvent,
} from "../types/admin";
import { inputValue, collectionsInRoot } from "../shared/utils/admin.utils";
import { nextSortKey, sortKeyLabel, sortRows } from "../shared/utils/table-sort.utils";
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
import { AdminRoleComponent } from "../admin-role/admin-role.component";
import { AnnouncementService } from "../announcement-service/announcement-service.service";
import { AdminService } from "../admin-service/admin.service";

const ROLE_REFRESH_DELAY_MS = 1000;

type RemovalRequest =
  | [type: "collection", object: AdminCollection]
  | [type: "user", object: AdminUser]
  | [type: "api-root", object: AdminRoot]
  | [type: "role-collection", object: RolePrivilege]
  | [type: "role", object: string];
type AdminBackEvent =
  | { type: "save-user"; data: AdminUser }
  | { type: "save-api-root" | "save-collection" | "cancel" };

/** Admin page for managing API roots, collections, roles, users and marking groups. */
@Component({
  selector: "app-admin-main",
  templateUrl: "./admin-main.component.html",
  styleUrls: [
    "./admin-main.component.css",
    "../bundle/bundle.component.css",
    "../shared/styles/admin.css",
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AdminMainComponent implements OnInit {
  protected collections: AdminCollection[] = [];
  protected collectionsShown: AdminCollection[] = [];
  protected users: AdminUser[] = [];
  protected apiRoots: AdminRoot[] = [];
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
  protected userExpanded = false;

  constructor(
    private modalService: NgbModal,
    private announcementService: AnnouncementService,
    private readonly envService: EnvService,
    protected readonly adminService: AdminService,
  ) {
    this.activeTab = "apiRoots";

    this.unassignedCollection = "<UNASSIGNED COLLECTION>";
  }

  /** Loads the users, API roots, collections and roles. */
  public ngOnInit() {
    this.getUsers();

    this.getApiRoots();

    this.getRoles();
  }

  /**
   * Sorts a table by a column. Sorting by the same column again reverses the order, and a third
   * time restores the original order.
   * @param col Field of the row to sort by.
   * @param table Table to sort: `collections`, `api-roots`, `users` or `roles`.
   */
  protected sort(col: string, table: string) {
    const rows = this.tableRows(table);
    if (rows.length === 0) return;

    if (!this.sortKey) this.setUnsortedTable(table);

    this.sortKey = nextSortKey(this.sortKey, col);
    const label = sortKeyLabel(this.sortKey);
    if (!label) {
      this.unsort(table);
      return;
    }

    // In this page's sort keys "des" is A to Z and "asc" is Z to A.
    sortRows(rows, (row) => this.cellValue(row, col, table), label === "asc");
  }

  /**
   * Gets the rows of a table.
   * @param table Name of the table.
   * @returns The rows of the table, or an empty array for an unknown table.
   */
  private tableRows(table: string): object[] {
    switch (table) {
      case "collections":
        return this.collectionsShown;
      case "api-roots":
        return this.apiRoots;
      case "users":
        return this.users;
      case "roles":
        return this.roleDetails.privileges ?? [];
      default:
        return [];
    }
  }

  /**
   * Gets the value of a row that a column is sorted by.
   * @param row Row of the table.
   * @param col Field of the row to read.
   * @param table Name of the table the row belongs to.
   * @returns The value of the cell, or an empty string when the row has none.
   */
  private cellValue(row: object, col: string, table: string): unknown {
    const source: unknown =
      table === "api-roots" && col !== "fragment" ? Reflect.get(row, "apiRoot") : row;
    if (!source || typeof source !== "object") return "";
    const value: unknown = Reflect.get(source, col);
    return Array.isArray(value) ? value[0] : value;
  }

  /**
   * Stores the current row order of every table and clears the sort key.
   * @param _table Name of the table being sorted.
   */
  private setUnsortedTable(_table: string) {
    this.sortKey = "";
    this.unsortedTable = {
      collections: [...this.collectionsShown],
      apiRoots: [...this.apiRoots],
      users: [...this.users],
      roles: [...this.roleDetails.privileges],
    };
  }

  /**
   * Restores the rows of a table to the order they had before sorting.
   * @param table Name of the table to restore.
   */
  private unsort(table: string) {
    if (table === "collections") this.collectionsShown = this.unsortedTable.collections;
    if (table === "api-roots") this.apiRoots = this.unsortedTable.apiRoots;
    if (table === "users") this.users = this.unsortedTable.users;
    if (table === "roles") this.roleDetails.privileges = this.unsortedTable.roles;

    this.sortKey = "";
  }

  /**
   * Gets the ids of the collections that are assigned to an API root.
   * @returns The collection ids.
   */
  private getApiRootsCollectionsIds() {
    const ids: string[] = [];
    this.apiRootsCollections.forEach((ar) => {
      ar.collections.forEach((c) => {
        ids.push(c.id);
      });
    });

    return ids;
  }

  /**
   * Finds an API root by its fragment.
   * @param fragment Fragment of the API root.
   * @returns The matching API root, or undefined when there is none.
   */
  protected getApiRootDetail(fragment: string) {
    return this.apiRoots.find((r) => r.fragment === fragment);
  }

  /**
   * Updates the listed collections to those of the selected API root.
   * @param event Selection event of the API root dropdown. Without one, the list is cleared.
   */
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

  /**
   * Loads the collection permissions of the selected role.
   * @param event Selection event of the role dropdown. Without one, the permissions are cleared.
   */
  protected onRoleChange(event: ValueChangeEvent | null = null) {
    if (event && inputValue(event)) {
      this.currentRole = inputValue(event);
      this.adminService
        .getAdminRole(this.currentRole)
        .then((resp) => {
          this.roleDetails = resp;
        })
        .catch((err: unknown) => {
          this.roleDetails = { privileges: [] };
          // A role that exists only in the OIDC provider has no permissions on the TAXII server.
          if (toApiError(err).status === 404) return;
          this.handleError(err, `Could not load role ${this.currentRole}.`);
        });
    } else {
      this.roleDetails = { privileges: [] };
    }
  }

  /** Loads the role names. */
  protected getRoles() {
    this.adminService.getAllRoles().then((roles) => {
      this.roles = roles;
    });
  }

  /** Loads the collections and groups them by API root. */
  protected getCollections() {
    this.sortKey = "";

    this.adminService.getAdminCollections().then((resp) => {
      this.collections = resp;
      this.updateApiRootsCollections();
    });
  }

  /** Loads the users. */
  protected getUsers() {
    this.sortKey = "";

    this.adminService
      .getAllUsers()
      .then((res) => {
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

  /** Loads the API roots and their collections. */
  protected getApiRoots() {
    this.sortKey = "";

    this.getCollections();

    this.adminService.getAdminApiRoots().then((resp: AdminRoot[]) => {
      this.apiRoots = resp;
      this.updateApiRootsCollections();
    });
  }

  /** Groups the collections by API root. */
  private updateApiRootsCollections() {
    this.apiRootsCollections = this.apiRoots.map((root: AdminRoot) => ({
      fragment: root.fragment,
      collections: collectionsInRoot(root, this.collections),
    }));
  }

  /**
   * Gets the collections of an API root, or a single collection of it.
   * @param apiRootName Fragment of the API root.
   * @param cid Id of the collection to get.
   * @returns The collections of the API root, or the collection with the given id when one is
   *   given.
   */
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

  /** Opens the collection editor for a new collection. */
  protected addCollection() {
    this.currentCollection = {};
  }
  /**
   * Opens the collection editor for an existing collection.
   * @param collection Collection to edit.
   */
  protected editCollection(collection: AdminCollection) {
    this.currentCollection = collection;
  }

  /**
   * Checks whether a role can read or write a collection.
   * @param roleDetail Permission of the role on the collection.
   * @param type Access to check: `read` or `write`.
   * @returns True when both the role and the collection allow the access.
   */
  protected getCollectionPerRolePermission(roleDetail: RolePrivilege, type: string): boolean {
    const collection = this.collections.find((item) => item.id === roleDetail.collection_id);
    return type === "read"
      ? !!(collection?.can_read && roleDetail.can_read)
      : !!(collection?.can_write && roleDetail.can_write);
  }

  /**
   * Opens the role dialog to add or edit a collection permission of a role.
   * @param roleName Name of the role.
   * @param roleDetail Permission to edit. Without one, a permission is added.
   */
  protected editRole(roleName: string | null = null, roleDetail: RolePrivilege | null = null) {
    this.modalRef = this.modalService.open(AdminRoleComponent);
    this.modalRef.componentInstance.roleDetailInput = roleDetail;
    this.modalRef.componentInstance.roleDetails = this.roleDetails;
    this.modalRef.componentInstance.role = roleName;
    this.modalRef.componentInstance.collections = this.collections;
    this.modalRef.componentInstance.apiRootsInput = this.apiRoots;
    this.modalRef.componentInstance.apiRootsCollections = this.apiRootsCollections;

    this.modalRef.result.then((resp: { type: string; role: string; roleDetail: RolePrivilege }) => {
      switch (resp.type) {
        case "save": {
          const revoked = !resp.roleDetail.can_read && !resp.roleDetail.can_write;
          this.refreshAfterRolePermissionChange(revoked && this.isLastRolePermission());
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

  /** Opens the role dialog to create a role. */
  protected newRole() {
    this.modalRef = this.modalService.open(AdminRoleComponent);
    this.modalRef.componentInstance.roleDetails = this.roleDetails;
    this.modalRef.componentInstance.collections = this.collections;
    this.modalRef.componentInstance.apiRootsInput = this.apiRoots;
    this.modalRef.componentInstance.apiRootsCollections = this.apiRootsCollections;

    this.modalRef.result.then((resp: { type: string; role: string; roleDetail: RolePrivilege }) => {
      switch (resp.type) {
        case "save": {
          setTimeout(() => {
            this.getRoles();
            this.onRoleChange({ target: { value: resp.role } });
          }, ROLE_REFRESH_DELAY_MS);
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

  /** Opens the role dialog to add a collection permission to the selected role. */
  protected addCollectionToRole() {
    this.editRole(this.currentRole);
  }

  /** Opens the API root editor for a new API root. */
  protected addApiRoot() {
    this.currentApiRoot = {};
  }

  /**
   * Opens the API root editor for an existing API root.
   * @param apiRoot API root to edit.
   */
  protected editApiRoot(apiRoot: AdminRoot) {
    this.currentApiRoot = apiRoot;
  }

  /**
   * Closes the open editor and reloads the data it changed.
   * @param event Result reported by the editor.
   */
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

  /** Closes any open editor. */
  protected resetCurrentSelections() {
    this.currentCollection = null;
    this.adminService.currentUser = null;
    this.currentApiRoot = null;
  }

  /**
   * Opens a section of the admin page.
   * @param tab Name of the section. An unknown name opens the collections section.
   */
  protected setTab(tab: string) {
    this.sortKey = "";

    this.envService.checkAuth("/admin");

    switch (tab) {
      case "users": {
        this.activeTab = "users";
        this.getUsers();
        break;
      }
      case "sso-users": {
        this.activeTab = "sso-users";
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

  /**
   * Removes a role from the readers or writers of a collection.
   * @param rootOfCollection Fragment of the API root the collection is assigned to.
   * @param cId Id of the collection.
   * @param role Role to remove.
   * @param roleType List to update: `readers` or `writers`.
   */
  protected removeRoleFromCollection(
    rootOfCollection: string,
    cId: string,
    role: string | null,
    roleType: "readers" | "writers",
  ) {
    const root = this.apiRoots.find((r) => r.fragment === rootOfCollection);
    const rw = root?.rws?.find((item) => item.cId === cId);
    if (!rw || !role) return;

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

  /** Removes the selected role after confirmation. */
  protected removeRole() {
    if (this.currentRole) this.removeObject("role", this.currentRole);
  }

  /**
   * Removes a collection, user, API root, role or role permission after confirmation.
   * @param request Type of the item to remove, followed by the item.
   */
  protected removeObject(...request: RemovalRequest) {
    const [type, object] = request;
    this.errorMessages = [];
    let messageData = {};

    this.modalRef = this.modalService.open(MessageDialogComponent, {
      ariaLabelledBy: "message-modal-title",
      windowClass: "imx-modal",
      centered: true,
    });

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
            .then(() => {
              this.removeRow(this.collections, (c) => c.id === object.id);
              this.removeRow(this.collectionsShown, (c) => c.id === object.id);
            })
            .catch((err: unknown) => {
              this.handleError(err, "Please check Collection assignment to API Root.");
            });
          break;
        }
        case "user": {
          this.adminService
            .deleteUser(object.user)
            .then(() => {
              this.removeRow(this.users, (u) => u.user === object.user);
            })
            .catch((err: unknown) => {
              this.handleError(err, "Please check Collection assignment to API Root.");
            });
          break;
        }
        case "api-root": {
          this.adminService
            .deleteApiRoot(object.fragment)
            .then(() => {
              this.removeRow(this.apiRoots, (r) => r.fragment === object.fragment);
            })
            .catch((err: unknown) => {
              this.handleError(err, "Please check Collection assignment to API Root.");
            });
          break;
        }
        case "role": {
          this.adminService
            .deleteRole(object)
            .then(() => {
              this.refreshAfterRoleDeleted();
            })
            .catch((err: unknown) => {
              if (toApiError(err).status === 404) {
                this.announcementService.show(
                  "Role not removed",
                  `Role ${object} is not on the TAXII server.`,
                  "error",
                  false,
                );
                return;
              }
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

          const fullRoot = this.apiRoots.find((r) => r.fragment === object.api_root);
          if (!fullRoot) return;

          const lastPermission = this.isLastRolePermission();

          let payload = {
            fragment: fullRoot.fragment,
            apiRoot: fullRoot.apiRoot,
            rws: fullRoot.rws,
          };

          this.adminService
            .postApiRoot(payload, false)
            .then((results) => {
              console.info(results);
              this.refreshAfterRolePermissionChange(lastPermission);
            })
            .catch((err: unknown) => {
              this.handleError(err, "Delete failed. Please check role parameters.");
            });

          break;
        }
      }
    });
  }

  /**
   * Removes the first matching row from a table.
   * @param rows Rows of the table.
   * @param matches Predicate that identifies the row to remove.
   */
  private removeRow<T>(rows: T[], matches: (row: T) => boolean) {
    const index = rows.findIndex(matches);
    if (index !== -1) rows.splice(index, 1);
  }

  /**
   * Checks whether the selected role has a single collection permission.
   * @returns True when the role has exactly one permission.
   */
  private isLastRolePermission(): boolean {
    return this.roleDetails?.privileges?.length === 1;
  }

  /** Clears the selected role and its permissions. */
  private clearSelectedRole() {
    this.currentRole = null;
    this.roleDetails = { privileges: [] };
  }

  /**
   * Reloads the roles and the permissions of the selected role after a permission change.
   * @param roleRemoved True to clear the selected role instead of reloading it.
   */
  private refreshAfterRolePermissionChange(roleRemoved: boolean) {
    setTimeout(() => {
      this.getRoles();
      if (roleRemoved) this.clearSelectedRole();
      else this.onRoleChange({ target: { value: this.currentRole ?? "" } });
    }, ROLE_REFRESH_DELAY_MS);
  }

  /** Clears the selected role and reloads the roles after a role is deleted. */
  private refreshAfterRoleDeleted() {
    this.clearSelectedRole();
    setTimeout(() => this.getRoles(), ROLE_REFRESH_DELAY_MS);
  }

  /**
   * Removes a collection after confirmation.
   * @param collection Collection to remove.
   */
  protected removeCollection(collection: AdminCollection) {
    this.errorMessages = [];

    this.modalRef = this.modalService.open(MessageDialogComponent, {
      ariaLabelledBy: "message-modal-title",
      windowClass: "imx-modal",
      centered: true,
    });

    const messageData = {
      title: "Remove Collection",
      message: "Please confirm you would like to remove collection: " + collection.title,
    };
    this.modalRef.componentInstance.messageObj = messageData;

    this.modalRef.result.then((resp: string) => {
      if (resp === "confirm") {
        this.adminService
          .deleteCollection(collection.id)
          .then(() => {
            this.getCollections();
          })
          .catch((err: unknown) => {
            this.handleError(err, "Please check Collection assignment to API Root.");
          });
      }
    });
  }

  /**
   * Displays an error announcement.
   * @param error Error to report.
   * @param defaultMsg Message shown when the error has no description.
   */
  protected handleError(error: unknown, defaultMsg = "") {
    const err = toApiError(error);
    if (err.status >= 400 && err.description) {
      this.announcementService.show("Error", err.description, "error", false);
    } else {
      this.announcementService.show("Error", defaultMsg, "error", false);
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

  /** Expands the sidebar. */
  protected enableSidebar() {
    this.expandSidebar = true;
  }

  /** Collapses the sidebar. */
  protected disableSidebar() {
    this.expandSidebar = false;
  }

  /**
   * Toggles the roles group of the sidebar.
   * @param event Click event.
   */
  protected clickRoles(event: Event) {
    event.stopPropagation();

    if (!this.expandSidebar) {
      this.expandSidebar = true;
      this.roleExpanded = true;
    } else {
      this.roleExpanded = !this.roleExpanded;
    }
  }

  /**
   * Toggles the users group of the sidebar.
   * @param event Click event.
   */
  protected clickUsers(event: Event) {
    event.stopPropagation();

    if (!this.expandSidebar) {
      this.expandSidebar = true;
      this.userExpanded = true;
    } else {
      this.userExpanded = !this.userExpanded;
    }
  }
}
