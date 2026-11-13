import { toApiError } from "../types/api";
import { AdminUser } from "../types/admin";
import { Component, Input, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { AnnouncementService } from "../announcement-service/announcement-service.service";
import { AdminService } from "../admin-service/admin.service";
import { EnvService } from "../env-service/env.service";
import { keycloakAddUserUrl } from "../shared/utils/admin.utils";
import { nextSortKey, sortKeyLabel, sortRows } from "../shared/utils/table-sort.utils";
import {
  faAngleDown,
  faAngleUp,
  faList,
  faTrash,
  faExternalLinkAlt,
  faPlus,
  faRetweet,
} from "@fortawesome/free-solid-svg-icons";
import { NgbModal, NgbModalRef } from "@ng-bootstrap/ng-bootstrap";
import { MessageDialogComponent } from "../dialogs/message-dialog/message-dialog.component";

/**
 * A list of users on the admin page. The page shows it twice: once for the TAXII server's users,
 * once for the OIDC provider's.
 */
@Component({
  selector: "app-admin-users-page",
  standalone: false,
  templateUrl: "./admin-users-page.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: [
    "../shared/styles/admin.css",
    "../admin-marking-group/admin-marking-group.component.css",
  ],
})
export class AdminUsersPageComponent implements OnInit {
  /** Which users the page lists: the TAXII server's, or the OIDC provider's. */
  @Input() source: "taxii" | "sso" = "taxii";

  /** The users listed, in the order shown. */
  protected users: AdminUser[] = [];
  /** The users in the order they were loaded, put back when the sort is cleared. */
  private unsortedUsers: AdminUser[] = [];

  protected loading = false;

  protected readonly faList = faList;
  protected readonly faTrash = faTrash;
  protected readonly faAngleDown = faAngleDown;
  protected readonly faAngleUp = faAngleUp;
  protected readonly faExternalLinkAlt = faExternalLinkAlt;
  protected readonly faPlus = faPlus;
  protected readonly faRecycle = faRetweet;

  /**
   * Column and direction the list is sorted by, such as `user-asc`. Empty when it is not sorted.
   */
  protected sortKey = "";
  /** The column the list is sorted by. Empty when it is not sorted. */
  protected col = "";

  private modalRef?: NgbModalRef;

  /** Where SSO users are created. Null when the OIDC provider has no page IMX can link to. */
  protected ssoAddUserUrl: string | null = null;

  constructor(
    private readonly announcementService: AnnouncementService,
    protected readonly adminService: AdminService,
    private readonly modalService: NgbModal,
    private readonly envService: EnvService,
  ) {}

  /** Works out where SSO users are created, and loads the list. */
  public ngOnInit(): void {
    if (this.envService.getConfig("oidc_provider") === "keycloak") {
      this.ssoAddUserUrl = keycloakAddUserUrl(this.envService.getConfig("oidc_issuer") ?? "");
    }

    this.refreshUsers();
  }

  /** TAXII users are created in IMX; SSO users are created in the OIDC provider, in a new tab. */
  protected addUser() {
    if (this.source === "taxii") this.adminService.addUser();
    else if (this.ssoAddUserUrl) window.open(this.ssoAddUserUrl, "_blank");
  }

  /** Reloads the list, keeping the current sort. */
  protected refreshUsers() {
    this.loading = true;

    this.getUsers()
      .then((users) => {
        this.users = users;
        this.unsortedUsers = [...users];

        this.sort(this.col);

        this.loading = false;
      })
      .catch((err) => {
        this.announcementService.show(
          `Error while retrieving users`,
          `Error occurred while retrieving users. ${err.message ? err.message : JSON.stringify(err)}`,
          "error",
          false,
        );
        this.users = [];
        this.loading = false;
      });
  }

  /** The users of this list's source. */
  private getUsers(): Promise<AdminUser[]> {
    return this.source === "sso"
      ? this.adminService.getSSOUsers()
      : this.adminService.getTaxiiUsers();
  }

  private getRoles(user: AdminUser) {
    if (!user.roles || user.roles.length == 0) {
      return "";
    }

    let str = "";

    user.roles.forEach((role: string) => {
      if (str !== "") {
        str += "\n";
      }

      str += role.trim();
    });

    return str;
  }

  /**
   * Sorts the list by a column. Clicking the same column again reverses the order, and a third
   * click clears the sort.
   */
  protected setSortKey(col: string) {
    this.sortKey = nextSortKey(this.sortKey, col, "asc");
    this.col = this.sortKey ? col : "";

    this.sort(col);
  }

  /** Applies the current sort to the list. */
  private sort(col: string) {
    if (this.users?.length === 0) {
      return;
    }

    const label = sortKeyLabel(this.sortKey);
    if (!label) this.unsort();
    else sortRows(this.users, (user) => Reflect.get(user, col), label === "des");
  }

  /** Puts the list back in the order it was loaded. */
  private unsort() {
    this.sortKey = "";
    this.col = "";
    this.users = [...this.unsortedUsers];
  }

  /** Placeholder for opening an SSO user in the OIDC provider. It does nothing yet. */
  protected openKeycloak(_user: AdminUser) {
    console.info("openKeycloak");
  }

  /** Asks for confirmation, then deletes a TAXII user and reloads the list. */
  protected confirmRemove(user: AdminUser) {
    this.modalRef = this.modalService.open(MessageDialogComponent);

    this.modalRef.componentInstance.messageObj = {
      title: "Remove User",
      message: "Please confirm you would like to remove user: <strong>" + user.user + "</strong>.",
    };

    this.modalRef.result.then((resp) => {
      if (resp !== "confirm") return;

      this.loading = true;

      this.adminService
        .deleteUser(user.user)
        .then(() => {
          setTimeout(() => {
            this.refreshUsers();
          }, 1000);
        })
        .catch((err: unknown) => {
          this.announcementService.show(
            "Error",
            toApiError(err).description || JSON.stringify(err),
            "error",
            false,
          );
          this.loading = false;
        });
    });
  }
}
