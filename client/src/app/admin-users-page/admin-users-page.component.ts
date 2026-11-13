import { toApiError } from "../types/api";
import { AdminUser } from "../types/admin";
import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { AnnouncementService } from "../announcement-service/announcement-service.service";
import { AdminService } from "../admin-service/admin.service";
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

@Component({
  selector: "app-admin-users-page",
  standalone: false,
  templateUrl: "./admin-users-page.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: [
    "./admin-users-page.component.css",
    "../dashboard/dashboard.component.css",
    "../admin-marking-group/admin-marking-group.component.css",
  ],
})
export class AdminUsersPageComponent implements OnInit {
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

  constructor(
    private readonly announcementService: AnnouncementService,
    protected readonly adminService: AdminService,
    private readonly modalService: NgbModal,
  ) {}

  public ngOnInit(): void {
    this.refreshUsers();
  }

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

  private getUsers(): Promise<AdminUser[]> {
    return this.adminService.getAllUsers();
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

  protected setSortKey(col: string) {
    this.sortKey = nextSortKey(this.sortKey, col, "asc");
    this.col = this.sortKey ? col : "";

    this.sort(col);
  }

  private sort(col: string) {
    if (this.users?.length === 0) {
      return;
    }

    const label = sortKeyLabel(this.sortKey);
    if (!label) this.unsort();
    else sortRows(this.users, (user) => Reflect.get(user, col), label === "des");
  }

  private unsort() {
    this.sortKey = "";
    this.col = "";
    this.users = [...this.unsortedUsers];
  }

  protected openKeycloak(_user: AdminUser) {
    console.info("openKeycloak");
  }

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
