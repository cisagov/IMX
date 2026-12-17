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

/** List of TAXII or SSO users on the admin page. */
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
  @Input() source: "taxii" | "sso" = "taxii";

  protected users: AdminUser[] = [];
  private unsortedUsers: AdminUser[] = [];

  protected loading = false;

  protected readonly faList = faList;
  protected readonly faTrash = faTrash;
  protected readonly faAngleDown = faAngleDown;
  protected readonly faAngleUp = faAngleUp;
  protected readonly faExternalLinkAlt = faExternalLinkAlt;
  protected readonly faPlus = faPlus;
  protected readonly faRecycle = faRetweet;

  protected sortKey = "";
  protected col = "";

  private modalRef?: NgbModalRef;

  protected ssoAddUserUrl: string | null = null;

  constructor(
    private readonly announcementService: AnnouncementService,
    protected readonly adminService: AdminService,
    private readonly modalService: NgbModal,
    private readonly envService: EnvService,
  ) {}

  /** Initializes the page and loads the users. */
  public ngOnInit(): void {
    if (this.envService.getConfig("oidc_provider") === "keycloak") {
      this.ssoAddUserUrl = keycloakAddUserUrl(this.envService.getConfig("oidc_issuer") ?? "");
    }

    this.refreshUsers();
  }

  /** Opens the form for adding a new user. */
  protected addUser() {
    if (this.source === "taxii") this.adminService.addUser();
    else if (this.ssoAddUserUrl) window.open(this.ssoAddUserUrl, "_blank");
  }

  /** Reloads the users. */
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

  /**
   * Gets the users to list.
   * @returns Promise that resolves with the users.
   */
  private getUsers(): Promise<AdminUser[]> {
    return this.source === "sso"
      ? this.adminService.getSSOUsers()
      : this.adminService.getTaxiiUsers();
  }

  /**
   * Gets the roles of a user as text.
   * @param user User to read the roles of.
   * @returns The roles of the user, one per line.
   */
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
   * Sorts the users by a column. Sorting by the same column again reverses the order, and a third
   * time restores the original order.
   * @param col Field of the user to sort by.
   */
  protected setSortKey(col: string) {
    this.sortKey = nextSortKey(this.sortKey, col, "asc");
    this.col = this.sortKey ? col : "";

    this.sort(col);
  }

  /**
   * Applies the current sort to the users.
   * @param col Field of the user to sort by.
   */
  private sort(col: string) {
    if (this.users?.length === 0) {
      return;
    }

    const label = sortKeyLabel(this.sortKey);
    if (!label) this.unsort();
    else sortRows(this.users, (user) => Reflect.get(user, col), label === "des");
  }

  /** Restores the users to their original order. */
  private unsort() {
    this.sortKey = "";
    this.col = "";
    this.users = [...this.unsortedUsers];
  }

  /**
   * Placeholder for opening a user in the SSO provider.
   * @param _user User to open.
   */
  protected openKeycloak(_user: AdminUser) {
    console.info("openKeycloak");
  }

  /**
   * Removes a user after confirmation.
   * @param user User to remove.
   */
  protected confirmRemove(user: AdminUser) {
    this.modalRef = this.modalService.open(MessageDialogComponent, {
      ariaLabelledBy: "message-modal-title",
      windowClass: "imx-modal",
      centered: true,
    });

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
