import { serverErrorMessage, toApiError } from "../types/api";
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

/** Pause before reloading roles after a change, carried over from the original refresh code. */
const ROLE_REFRESH_DELAY_MS = 1000;

/** What `removeObject` can remove, with the item to remove. */
type RemovalRequest =
  | [type: "collection", object: AdminCollection]
  | [type: "user", object: AdminUser]
  | [type: "api-root", object: AdminRoot]
  | [type: "role-collection", object: RolePrivilege]
  | [type: "role", object: string];
/** What an editor reports when it closes. */
type AdminBackEvent =
  | { type: "save-user"; data: AdminUser }
  | { type: "save-api-root" | "save-collection" | "cancel" };

/**
 * The admin page: a sidebar of sections and, beside it, the list or editor for the section that
 * is open.
 *
 * The page loads the TAXII server's API roots, collections and roles and hands them to the
 * editors. Marking groups, users and TAXII sync have components of their own, shown here by
 * section.
 */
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
  /** Every collection on the TAXII server. */
  protected collections: AdminCollection[] = [];
  /**
   * The collections listed on the Collections tab: those of the picked API root, or the ones no
   * API root uses.
   */
  protected collectionsShown: AdminCollection[] = [];
  protected users: AdminUser[] = [];
  /** Every API root on the TAXII server. */
  protected apiRoots: AdminRoot[] = [];
  /** Each API root's collections, derived from `apiRoots` and `collections`. */
  protected apiRootsCollections: RootCollections[] = [];
  /** The section that is open. */
  protected activeTab: string;
  /** Role names from the TAXII server and the OIDC provider. */
  protected roles: string[] = [];
  /** Collection permissions of the role picked on the Roles tab. */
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

  /**
   * The collection open in the editor: null when it is closed, an empty object for a new
   * collection.
   */
  protected currentCollection: Partial<AdminCollection> | null = null;
  /**
   * The API root open in the editor: null when it is closed, an empty object for a new API root.
   */
  protected currentApiRoot: Partial<AdminRoot> | null = null;
  /**
   * Fragment of the API root picked on the Collections tab. Empty when none is picked, or when
   * the unassigned collections are listed.
   */
  protected selectedApiRoot = "";
  /** The role picked on the Roles tab. */
  protected currentRole: string | null = null;
  protected errorMessages: string[] = [];
  private modalRef: any;
  /** Label of the dropdown entry that lists the collections no API root uses. */
  protected unassignedCollection: string;

  /**
   * Column and direction the open table is sorted by, such as `title-des`. Empty when it is not
   * sorted.
   */
  protected sortKey = "";
  /** Each table's row order from before it was sorted, put back when the sort is cleared. */
  protected unsortedTable = {
    collections: [] as AdminCollection[],
    apiRoots: [] as AdminRoot[],
    users: [] as AdminUser[],
    roles: [] as RolePrivilege[],
  };

  protected autoConfirm = false;
  /** Whether the sidebar shows its labels. It expands while the pointer is over it. */
  protected expandSidebar = false;

  /** Whether the Roles group in the sidebar is open. */
  protected roleExpanded = false;
  /** Whether the Users group in the sidebar is open. */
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

  /** Loads the users, the API roots with their collections, and the roles. */
  public ngOnInit() {
    this.getUsers();

    this.getApiRoots();

    this.getRoles();
  }

  /**
   * Sorts one of the page's tables by a column. Clicking the same column again reverses the
   * order, and a third click puts the rows back as they were.
   *
   * @param col Field of the row to sort by.
   * @param table Which table: `collections`, `api-roots`, `users` or `roles`.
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

  /** The rows behind one of the page's tables. */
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

  /** API root rows keep every column except the fragment on their nested `apiRoot` object. */
  private cellValue(row: object, col: string, table: string): unknown {
    const source: unknown =
      table === "api-roots" && col !== "fragment" ? Reflect.get(row, "apiRoot") : row;
    if (!source || typeof source !== "object") return "";
    const value: unknown = Reflect.get(source, col);
    return Array.isArray(value) ? value[0] : value;
  }

  /** Remembers every table's current row order. */
  private setUnsortedTable(_table: string) {
    this.sortKey = "";
    this.unsortedTable = {
      collections: [...this.collectionsShown],
      apiRoots: [...this.apiRoots],
      users: [...this.users],
      roles: [...this.roleDetails.privileges],
    };
  }

  /** Puts a table's rows back in the order they had before sorting. */
  private unsort(table: string) {
    if (table === "collections") this.collectionsShown = this.unsortedTable.collections;
    if (table === "api-roots") this.apiRoots = this.unsortedTable.apiRoots;
    if (table === "users") this.users = this.unsortedTable.users;
    if (table === "roles") this.roleDetails.privileges = this.unsortedTable.roles;

    this.sortKey = "";
  }

  /** Ids of every collection that is assigned to an API root. */
  private getApiRootsCollectionsIds() {
    const ids: string[] = [];
    this.apiRootsCollections.forEach((ar) => {
      ar.collections.forEach((c) => {
        ids.push(c.id);
      });
    });

    return ids;
  }

  /** The API root with this fragment. */
  protected getApiRootDetail(fragment: string) {
    return this.apiRoots.find((r) => r.fragment === fragment);
  }

  /**
   * Lists the collections of the API root picked on the Collections tab, or the ones no API root
   * uses when that entry is picked. Called without an event, it empties the list.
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
   * Loads the collection permissions of the role picked on the Roles tab. A role that exists only
   * in the OIDC provider has none. Called without an event, it empties the table.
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

  /** Reloads the role names. */
  protected getRoles() {
    this.adminService.getAllRoles().then((roles) => {
      this.roles = roles;
    });
  }

  /** Reloads the collections and regroups them by API root. */
  protected getCollections() {
    this.sortKey = "";

    this.adminService.getAdminCollections().then((resp) => {
      this.collections = resp;
      this.updateApiRootsCollections();
    });
  }

  /** Reloads the TAXII and SSO users. */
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

  /** Reloads the API roots and the collections. */
  protected getApiRoots() {
    this.sortKey = "";

    this.getCollections();

    this.adminService.getAdminApiRoots().then((resp: AdminRoot[]) => {
      this.apiRoots = resp;
      this.updateApiRootsCollections();
    });
  }

  /** Rebuilds the per-root collection lists; called whenever roots or collections reload. */
  private updateApiRootsCollections() {
    this.apiRootsCollections = this.apiRoots.map((root: AdminRoot) => ({
      fragment: root.fragment,
      collections: collectionsInRoot(root, this.collections),
    }));
  }

  /** An API root's collections, or the one with the given id among them. */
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

  /** Opens the collection editor on a new collection. */
  protected addCollection() {
    this.currentCollection = {};
  }
  /** Opens the collection editor on an existing collection. */
  protected editCollection(collection: AdminCollection) {
    this.currentCollection = collection;
  }

  /**
   * Whether a role can in fact read or write a collection: the role must have the permission, and
   * the collection itself must allow it.
   */
  protected getCollectionPerRolePermission(roleDetail: RolePrivilege, type: string): boolean {
    const collection = this.collections.find((item) => item.id === roleDetail.collection_id);
    return type === "read"
      ? !!(collection?.can_read && roleDetail.can_read)
      : !!(collection?.can_write && roleDetail.can_write);
  }

  /**
   * Opens the role dialog to change one of a role's collection permissions, or to add one when
   * none is given. The Roles tab is refreshed when the dialog saves.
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

  /** Opens the role dialog to create a role, then selects the new role. */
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

  /** Opens the role dialog to give the picked role a permission on another collection. */
  protected addCollectionToRole() {
    this.editRole(this.currentRole);
  }

  /** Opens the API root editor on a new API root. */
  protected addApiRoot() {
    this.currentApiRoot = {};
  }

  /** Opens the API root editor on an existing API root. */
  protected editApiRoot(apiRoot: AdminRoot) {
    this.currentApiRoot = apiRoot;
  }

  /** Handles an editor closing: reloads what it may have changed and shows the list again. */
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

  /** Closes whichever editor is open. */
  protected resetCurrentSelections() {
    this.currentCollection = null;
    this.adminService.currentUser = null;
    this.currentApiRoot = null;
  }

  /**
   * Opens a section of the page, reloading its data and closing any open editor. An unknown name
   * opens Collections.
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
   * Takes a role out of a collection's readers or writers in the API roots held by this page.
   * Nothing is saved until the API root is posted.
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

  /** Asks to remove the role picked on the Roles tab. */
  protected removeRole() {
    if (this.currentRole) this.removeObject("role", this.currentRole);
  }

  /**
   * Asks for confirmation, then removes a collection, a user, an API root, a role, or one of a
   * role's collection permissions.
   *
   * A role is removed from the TAXII server and then from the OIDC provider. A collection
   * permission is removed by saving the API root without the role among that collection's readers
   * and writers.
   */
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
            .catch((err: unknown) => {
              // A role that exists only in the OIDC provider is unknown to the TAXII server.
              if (toApiError(err).status !== 404) throw err;
            })
            .then(async () => {
              this.refreshAfterRoleDeleted();
              await this.removeRoleFromOidcProvider(object);
            })
            .catch((err: unknown) => {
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

  /** Takes the first matching row out of a table, leaving the table alone when nothing matches. */
  private removeRow<T>(rows: T[], matches: (row: T) => boolean) {
    const index = rows.findIndex(matches);
    if (index !== -1) rows.splice(index, 1);
  }

  /** Whether the selected role has a permission on only one collection. */
  private isLastRolePermission(): boolean {
    return this.roleDetails?.privileges?.length === 1;
  }

  /** Deselects the role and empties its permissions table. */
  private clearSelectedRole() {
    this.currentRole = null;
    this.roleDetails = { privileges: [] };
  }

  /**
   * Refreshes the Roles tab after the selected role gained, changed or lost a collection
   * permission. A role that loses its last permission no longer exists, so it is deselected;
   * otherwise its permissions are reloaded.
   */
  private refreshAfterRolePermissionChange(roleRemoved: boolean) {
    setTimeout(() => {
      this.getRoles();
      if (roleRemoved) this.clearSelectedRole();
      else this.onRoleChange({ target: { value: this.currentRole ?? "" } });
    }, ROLE_REFRESH_DELAY_MS);
  }

  /** Refreshes the Roles tab after a role was deleted outright. */
  private refreshAfterRoleDeleted() {
    this.clearSelectedRole();
    setTimeout(() => this.getRoles(), ROLE_REFRESH_DELAY_MS);
  }

  /**
   * A deleted role is also deleted from the OIDC provider, which takes it away from every user
   * who had it. The TAXII server has already removed the role by this point, so a failure here
   * is reported on its own.
   */
  private async removeRoleFromOidcProvider(role: string) {
    try {
      await this.adminService.deleteSsoRole(role);
    } catch (error) {
      this.announcementService.show(
        "Role not removed from OIDC provider",
        `Role ${role} was removed from the TAXII server, but not from the OIDC provider. ${serverErrorMessage(error) ?? toApiError(error).message}`,
        "error",
        false,
      );
    }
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
          .then(() => {
            this.getCollections();
          })
          .catch((err: unknown) => {
            this.handleError(err, "Please check Collection assignment to API Root.");
          });
      }
    });
  }

  /** Announces the server's description of a failure, or the given message when it has none. */
  protected handleError(error: unknown, defaultMsg = "") {
    const err = toApiError(error);
    if (err.status >= 400 && err.description) {
      this.announcementService.show("Error", err.description, "error", false);
    } else {
      this.announcementService.show("Error", defaultMsg, "error", false);
    }
  }

  /** The collection with this id. */
  protected getCollectionById(cId: string) {
    return this.collections.find((c) => c.id === cId);
  }

  /** Expands the sidebar when the pointer enters it. */
  protected enableSidebar() {
    this.expandSidebar = true;
  }

  /** Collapses the sidebar when the pointer leaves it. */
  protected disableSidebar() {
    this.expandSidebar = false;
  }

  /** Opens or closes the Roles group in the sidebar. A collapsed sidebar is expanded first. */
  protected clickRoles(event: Event) {
    event.stopPropagation();

    if (!this.expandSidebar) {
      this.expandSidebar = true;
      this.roleExpanded = true;
    } else {
      this.roleExpanded = !this.roleExpanded;
    }
  }

  /** Opens or closes the Users group in the sidebar. A collapsed sidebar is expanded first. */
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
