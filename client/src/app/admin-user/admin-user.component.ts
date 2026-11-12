import { toApiError } from "../types/api";
import { AdminUser } from "../types/admin";
import { inputValue } from "../admin-service/admin.utils";
import {
  Component,
  OnInit,
  Input,
  Output,
  EventEmitter,
  OnDestroy,
  ChangeDetectionStrategy,
} from "@angular/core";
import { StixService } from "@app/stix-service.service";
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

@Component({
  selector: "app-admin-user",
  templateUrl: "./admin-user.component.html",
  styleUrls: [
    "./admin-user.component.css",
    "../dashboard/dashboard.component.css",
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
  private hasCert = false;

  protected pem: string = "";
  protected certType: "" | "pk12" | "crt" = "";

  protected loading = false;

  constructor(
    public stixService: StixService,
    private readonly announcementService: AnnouncementService,
    private readonly envService: EnvService,
    private readonly adminService: AdminService,
  ) {
    this.newRole = "";

    this.back = new EventEmitter();
  }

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

    this.adminService.getAdminRoles().then((resp: any) => {
      this.existingRoles = resp.body;

      this.existingRoles = this.filterExistingRoles();
    });

    this.hasCertificate();
  }

  public ngOnDestroy(): void {
    this.adminService.currentUser = null;
  }

  private filterExistingRoles() {
    return this.existingRoles.filter((r) => !this.user.roles.some((ur) => ur === r));
  }

  private showPassword() {
    return false;
  }

  protected editUsername() {
    this.editingUsername = true;

    if (this.user.user) {
      this.currentUsername = this.user.user;
    } else {
      this.currentUsername = "";
    }
  }

  protected saveUsername() {
    this.user.user = this.currentUsername;
    this.editingUsername = false;
  }

  protected cancelUsername() {
    this.editingUsername = false;
    this.currentUsername = "";
  }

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

  protected removeRole(roleIndex: number) {
    const role = this.user.roles.splice(roleIndex, 1);

    const index = this.existingRoles.indexOf(role[0]);
    if (index < 0) {
      this.existingRoles.push(role[0]);
    }

    this.newRole = "";
  }

  protected async backToMain(event: string | null = null) {
    try {
      this.errorMessages = [];

      this.loading = true;

      if (event === "save") {
        if (this.hasCert) {
          await this.removeCertificate();
          await this.assignCertificate();
        }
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
          const payload: any = {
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
            .then((data: any) => {
              if (data.password) {
                emitObj.data.password = data.password;
                emitObj.data.user = data.user;
                this.announcementService.show(
                  "Successfully Uploaded User Certificate",
                  "User certificate was successfully uploaded.",
                  "success",
                  false,
                );

                this.closeComponent();
              }
            })
            .catch((err: any) => {
              console.error(err);
              this.announcementService.show(
                "Failed To Upload Cert",
                "TAXII Server has failed to upload user certificate: " + err.message,
                "error",
                false,
              );
              this.loading = false;
            });
        } else {
          this.adminService
            .postUser(this.user, create)
            .then((resp: any) => {
              if (this.errorMessages.length === 0 && resp.password) {
                emitObj.data.password = resp.password;
                this.closeComponent();
              }
            })
            .catch((err: any) => {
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

  protected selectRole(event: any) {
    if (inputValue(event)) {
      this.newRole = event.target.value;
    }
  }

  private hasCertificate() {
    this.adminService
      .getCertUser(this.user.user)
      .then((resp: any) => {
        if (resp?.username) this.hasCert = true;
        else this.hasCert = false;
      })
      .catch((err) => {
        console.info(err);
        this.hasCert = false;
      });
  }

  //TODO
  private postRoles() {
    return new Promise((resolve) => {
      resolve(true);
    });
  }

  private getCert() {
    return new Promise((resolve) => {
      resolve(true);
    });
  }

  private async assignCertificate() {
    try {
      const response: any = await this.postRoles();
      if (response.body) {
        try {
          await this.adminService.postCertUser(this.user.user);
          this.hasCert = true;

          this.announcementService.show(
            "Certificate generated",
            "Certificate has been generated and assigned to the user",
            "success",
            false,
          );
          try {
            const certRes: any = await this.getCert();
            if (certRes.data) {
              this.stixService.certFound = true;
              this.stixService.cert = certRes.data.pkcs10;
            }
          } catch (error) {
            const err = toApiError(error);
            console.error("Cert is not for user");
            console.error(err);
          }
        } catch (imxErr) {
          this.adminService
            .deleteUser(response.body.user.user)
            .then(() => {
              this.handleError(imxErr, "Failed to post Cert to IMX Server");
            })
            .catch((err) => {
              this.handleError(
                err,
                "Error while creating user certificate: certificate persists on TAXII Server",
              );
            });
        }
      } else this.handleError({}, "TAXII Server did not properly return certification");
    } catch (error) {
      const err = toApiError(error);
      this.handleError(err, "Failed to request TAXII Client for self-signed cert");
    }
  }

  private getUserCert() {
    return new Promise((resolve) => {
      //TODO
      resolve(true);
    });
  }

  private deleteUserCert() {
    return new Promise((resolve) => {
      //TODO
      resolve(true);
    });
  }

  private deleteUserTaxiiCert(username: string) {
    return this.adminService.deleteUser(username);
  }

  private isCertRemoved() {
    return new Promise((resolve) => {
      //TODO
      resolve(true);
    });
  }

  private async deleteCertFromIMX(isErr: boolean) {
    try {
      const imxResp: any = await this.deleteUserCert();
      if (imxResp.body?.data) {
        this.hasCert = false;
        this.stixService.certFound = isErr ? false : this.stixService.certFound;
        this.stixService.cert = isErr ? "" : this.stixService.cert;

        this.announcementService.show(
          "Successfully removed certificate",
          "The certificate associated with the user has been removed",
          "success",
          false,
        );

        await this.isCertRemoved();
      } else this.handleError({}, "Failed to remove certificate");
    } catch (imxErr) {
      this.handleError(imxErr, "IMX Server failed to removed the certificate for user");
    }
  }

  private async removeCertificate() {
    try {
      const resp: any = await this.getUserCert();
      if (resp.body?.username) {
        const username = resp.body.username;
        try {
          await this.deleteUserTaxiiCert(username);
          await this.deleteCertFromIMX(false);
        } catch (taxiiErr) {
          console.error(taxiiErr);
          await this.deleteCertFromIMX(true);
        }
      } else
        this.handleError({}, "IMX Server failed to find the certificate associated with the user");
    } catch (error) {
      const err = toApiError(error);
      this.handleError(err, "IMX Server failed to find the certificate associated with the user");
    }
  }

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

  protected removeFile(event: Event) {
    event.stopPropagation();
    this.pem = "";
    this.certType = "";
  }

  protected isValid() {
    if (!this.user.user && !this.pem) return false;

    return true;
  }

  protected isCert() {
    return this.user.user?.includes("CN=");
  }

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
