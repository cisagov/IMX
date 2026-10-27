import { AdminUser } from "../types/admin";
import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { AnnouncementService } from "../announcement-service/announcement-service.service";
import { AdminService } from "../admin-service/admin.service";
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
import { StixService } from "../stix-service.service";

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
    public readonly adminService: AdminService,
    private readonly modalService: NgbModal,
    private readonly stixService: StixService,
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
    this.col = col;

    if (!this.sortKey) {
      this.sortKey = `${col}-asc`;
    } else {
      //Same column
      if (this.sortKey.split("-")[0] == col) {
        const sortMethod = this.sortKey.split("-")[1];
        if (sortMethod == "asc") {
          this.sortKey = `${col}-des`;
        } else {
          this.sortKey = "";
          this.col = "";
        }
      }
      //Not same column
      else {
        this.sortKey = `${col}-asc`;
      }
    }

    this.sort(col);
  }

  private sort(col: string) {
    if (this.users?.length === 0) {
      return;
    }

    if (!this.sortKey) this.unsort();
    else {
      if (this.sortKey.split("-")[1] == "asc") {
        this.sortUsers(col);
      } else {
        this.sortUsers(col).reverse();
      }
    }
  }

  private unsort() {
    this.sortKey = "";
    this.col = "";
    this.users = [...this.unsortedUsers];
  }

  private sortUsers(key: string | number) {
    return this.users.sort((a, b) =>
      String(Reflect.get(a, key) ?? "")
        .toLowerCase()
        .localeCompare(String(Reflect.get(b, key) ?? "").toLowerCase()),
    );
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
        .catch((err: any) => {
          this.announcementService.show(
            "Error",
            err.description ? err.description : JSON.stringify(err),
            "error",
            false,
          );
          this.loading = false;
        });
    });
  }
}
