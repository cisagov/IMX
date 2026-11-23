import { toApiError } from "../types/api";
import { AdminUser, Pkcs12UserPayload } from "../types/admin";
import { inputValue } from "../shared/utils/admin.utils";
import {
  Component,
  OnInit,
  Input,
  Output,
  EventEmitter,
  OnDestroy,
  ChangeDetectionStrategy,
} from "@angular/core";
import {
  faChevronLeft,
  faEdit,
  faSave,
  faStop,
  faTrash,
  faTrashAlt,
  faPlus,
  faBan,
  faKey,
} from "@fortawesome/free-solid-svg-icons";
import { EnvService } from "../env-service/env.service";
import { AnnouncementService } from "../announcement-service/announcement-service.service";
import { AdminService } from "../admin-service/admin.service";

/** Editor for creating and editing a TAXII user. */
@Component({
  selector: "app-admin-user",
  templateUrl: "./admin-user.component.html",
  styleUrls: [
    "./admin-user.component.css",
    "../shared/styles/admin.css",
    "../admin-marking-group/admin-marking-group.component.css",
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AdminUserComponent implements OnInit, OnDestroy {
  @Input() userInput: Partial<AdminUser> = {};
  @Output() back: EventEmitter<any>;

  protected newObject = true;
  protected newRole = "";
  protected addNewRole = false;

  protected readonly faChevronLeft = faChevronLeft;
  protected readonly faEdit = faEdit;
  protected readonly faSave = faSave;
  protected readonly faStop = faStop;
  protected readonly faTrash = faTrash;
  protected readonly faTrashAlt = faTrashAlt;
  protected readonly faPlus = faPlus;
  protected readonly faBan = faBan;
  protected readonly faKey = faKey;

  protected editingUsername = false;
  protected currentUsername = "";
  protected user: AdminUser = { user: "", roles: [] };
  protected errorMessages: string[] = [];
  protected existingRoles: string[] = [];

  protected isChecked = false;

  protected pem: string = "";
  protected certType: "" | "pk12" | "crt" = "";

  protected loading = false;

  constructor(
    private readonly announcementService: AnnouncementService,
    private readonly envService: EnvService,
    private readonly adminService: AdminService,
  ) {
    this.newRole = "";

    this.back = new EventEmitter();
  }

  /** Initializes the editor from the given user and loads the available roles. */
  public ngOnInit(): void {
    this.newObject = Object.keys(this.userInput).length === 0;

    this.user = { user: "", roles: [], ...this.userInput };
    delete this.user.authType;

    this.user.roles = this.user?.roles?.length > 0 ? this.user.roles.slice() : [];

    if (this.newObject) {
      this.user.user = "";
      this.user.roles = [];
      this.user.password = null;
      this.editingUsername = true;
    }

    this.adminService.getAllRoles().then((roles) => {
      this.existingRoles = roles;

      this.existingRoles = this.filterExistingRoles();
    });
  }

  /** Closes the user editor. */
  public ngOnDestroy(): void {
    this.adminService.currentUser = null;
  }

  /**
   * Gets the roles the user does not have.
   * @returns The roles that can be added to the user.
   */
  private filterExistingRoles() {
    return this.existingRoles.filter((r) => !this.user.roles.some((ur) => ur === r));
  }

  /**
   * Checks whether the password is shown.
   * @returns Always false.
   */
  private showPassword() {
    return false;
  }

  /** Enables editing of the username. */
  protected editUsername() {
    this.editingUsername = true;

    if (this.user.user) {
      this.currentUsername = this.user.user;
    } else {
      this.currentUsername = "";
    }
  }

  /** Applies the edited username. */
  protected saveUsername() {
    this.user.user = this.currentUsername;
    this.editingUsername = false;
  }

  /** Discards the edited username. */
  protected cancelUsername() {
    this.editingUsername = false;
    this.currentUsername = "";
  }

  /** Adds the selected role to the user. */
  protected addRole() {
    if (!this.newRole) return;
    if (this.user.roles) {
      this.user.roles.push(this.newRole);
    } else {
      this.user["roles"] = [];
      this.user.roles.push(this.newRole);
    }

    const index = this.existingRoles.indexOf(this.newRole);
    if (index >= 0) {
      this.existingRoles.splice(index, 1);
    }

    this.newRole = "";
  }

  /**
   * Removes a role from the user.
   * @param roleIndex Position of the role to remove.
   */
  protected removeRole(roleIndex: number) {
    const role = this.user.roles.splice(roleIndex, 1);

    const index = this.existingRoles.indexOf(role[0]);
    if (index < 0) {
      this.existingRoles.push(role[0]);
    }

    this.newRole = "";
  }

  /**
   * Closes the editor, saving the user when requested.
   * @param event `save` to save before closing. Any other value cancels.
   */
  protected async backToMain(event: string | null = null) {
    try {
      this.errorMessages = [];

      this.loading = true;

      if (event === "save") {
        let create = false;
        const emitObj = { type: "save-user", data: this.user };

        if (this.newObject) {
          // New object
          create = true;
        } else {
          // Update existing object
          create = false;
        }

        this.user.password = this.user.password ? this.user.password : null;

        // User needs to be a part of at a minimum a predefined group if it is defined in env file
        if (
          this.user.roles &&
          this.envService.getConfigObj("adminServer", "baselineGroup") &&
          this.envService.getConfigObj("adminServer", "baselineGroup").length > 0 &&
          !this.user.roles.find(
            (r) => r === this.envService.getConfigObj("adminServer", "baselineGroup"),
          )
        ) {
          this.user.roles.push(this.envService.getConfigObj("adminServer", "baselineGroup"));
        }

        if (this.pem && this.certType) {
          const payload: Pkcs12UserPayload = {
            roles: this.user.roles,
          };

          if (this.user.password) {
            payload.password = this.user.password;
          }

          if (this.certType == "crt") {
            payload.pem = this.pem;
          } else if (this.certType == "pk12") {
            payload.p12 = this.pem;
          }

          this.adminService
            .postPkcs12(payload)
            .then((data) => {
              if (data.password) {
                emitObj.data.password = data.password;
                emitObj.data.user = data.user ?? emitObj.data.user;
                this.announcementService.show(
                  "Successfully Uploaded User Certificate",
                  "User certificate was successfully uploaded.",
                  "success",
                  false,
                );

                this.closeComponent();
              }
            })
            .catch((err: unknown) => {
              console.error(err);
              this.announcementService.show(
                "Failed To Upload Cert",
                "TAXII Server has failed to upload user certificate: " + toApiError(err).message,
                "error",
                false,
              );
              this.loading = false;
            });
        } else {
          this.adminService
            .postUser(this.user, create)
            .then((resp) => {
              if (this.errorMessages.length === 0 && resp.password) {
                emitObj.data.password = resp.password;
                this.closeComponent();
              }
            })
            .catch((err: unknown) => {
              this.handleError(err, "Please check user parameters.");
            });
        }
      } else {
        const _emitObj = { type: "cancel" };
        this.closeComponent(true);
      }
    } catch (error) {
      const _e = toApiError(error);
      this.loading = false;
    }
  }

  /**
   * Displays an error message in the editor.
   * @param error Error to report.
   * @param defaultMsg Message shown when the error has no description.
   */
  private handleError(error: unknown, defaultMsg = "") {
    const err = toApiError(error);
    this.loading = false;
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
   * Selects the role chosen in the dropdown.
   * @param event Selection event of the role dropdown.
   */
  protected selectRole(event: any) {
    if (inputValue(event)) {
      this.newRole = event.target.value;
    }
  }

  /**
   * Reads the uploaded certificate file.
   * @param event Change event of the file input.
   */
  protected onFileChanged(event: Event) {
    const files = event.target instanceof HTMLInputElement ? event.target.files : null;
    if (!files?.length) {
      this.pem = "";
      this.certType = "";
      return;
    }

    for (let file of files) {
      const ext = file.name.split(".").pop()?.toLowerCase();
      const fileReader = new FileReader();

      if (ext === "pem" || ext === "crt") {
        fileReader.onload = () => {
          let text = fileReader.result as string;
          text = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
          const escaped = text.replace(/\n/g, "\n");

          this.certType = "crt";
          this.pem = escaped;
        };

        fileReader.readAsText(file);
      } else if (ext === "p12") {
        fileReader.readAsArrayBuffer(file);

        fileReader.onload = () => {
          const arrayBuffer = fileReader.result as ArrayBuffer;
          const uint8Array = new Uint8Array(arrayBuffer);

          let binary = "";
          uint8Array.forEach((byte) => (binary += String.fromCharCode(byte)));
          const base64 = btoa(binary);

          this.certType = "pk12";
          this.pem = base64;
        };
      }
    }
  }

  /**
   * Removes the uploaded certificate.
   * @param event Click event.
   */
  protected removeFile(event: Event) {
    event.stopPropagation();
    this.pem = "";
    this.certType = "";
  }

  /**
   * Checks whether the user can be saved.
   * @returns True when the user has a name or a certificate.
   */
  protected isValid() {
    if (!this.user.user && !this.pem) return false;

    return true;
  }

  /**
   * Checks whether the user authenticates with a certificate.
   * @returns True when the username is a certificate subject.
   */
  protected isCert() {
    return this.user.user?.includes("CN=");
  }

  /**
   * Closes the editor and returns to the list of users.
   * @param skip True to close immediately, false to close after a short delay.
   */
  protected closeComponent(skip = false) {
    if (skip) {
      this.adminService.currentUser = null;
    } else {
      setTimeout(() => {
        this.adminService.currentUser = null;
      }, 1000);
    }
  }
}
