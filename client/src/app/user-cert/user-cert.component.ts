import { Component, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { EnvService } from "../env-service/env.service";
import { faPlus, faTrash } from "@fortawesome/free-solid-svg-icons";
import { AnnouncementService } from "../announcement-service/announcement-service.service";
import { AdminService } from "../admin-service/admin.service";

@Component({
  selector: "app-user-cert",
  templateUrl: "./user-cert.component.html",
  styleUrls: ["./user-cert.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class UserCertComponent {
  payload: {
    pem: string;
    password: string;
    roles: string[];
  } = {
    pem: "",
    password: "",
    roles: [],
  };

  faPlus = faPlus;
  faTrash = faTrash;

  roles: string[] = [];

  selectedRole = "";

  loading = false;

  constructor(
    public activeModal: NgbActiveModal,
    private envService: EnvService,
    private announcementService: AnnouncementService,
    private readonly adminService: AdminService,
  ) {}

  ngOnInit() {
    this.adminService
      .getAdminRoles()
      .then((roles) => {
        this.roles = roles ?? [];
      })
      .catch((err: unknown) => {
        console.error("Failed to retrieve roles", err);
      });
  }

  /**
   * Filters roles dropdown based on what role was added
   */
  filterRoles() {
    return this.roles.filter((r) => !this.payload.roles.some((ur) => ur === r));
  }

  /**
   * Add role to payload's roles
   * @param role Role to be added
   */
  addRole(role: string) {
    this.payload.roles.push(role);
    this.selectedRole = "";
  }

  /**
   * Removes role from payload's roles
   * @param role Role to be removed
   */
  removeRole(role: string) {
    this.payload.roles = this.payload.roles.filter((r) => r !== role);
  }

  close() {
    this.activeModal.close();
  }

  createUser() {
    this.adminService
      .postPkcs12(this.payload)
      .then(() => {
        this.announcementService.show(
          "Successfully Uploaded User Certificate",
          "User certificate was successfully uploaded.",
          "success",
          false,
        );
        this.close();
      })
      .catch((err: any) => {
        console.error(err);
        this.announcementService.show(
          "Failed To Upload Cert",
          "TAXII Server has failed to upload user certificate: " + err.message,
          "error",
          false,
        );
      });
  }

  /**
   * Parse and encode the .p12 file as a base64 string
   * @param event upload event that includes the file uploaded
   */
  onFileChanged(event: Event) {
    const files = event.target instanceof HTMLInputElement ? event.target.files : null;
    if (!files?.length) {
      this.payload.pem = "";
      return;
    }

    for (let file of files) {
      const fileReader = new FileReader();

      fileReader.readAsArrayBuffer(file);

      fileReader.onload = () => {
        const arrayBuffer = fileReader.result as ArrayBuffer;
        const uint8Array = new Uint8Array(arrayBuffer);

        let binary = "";
        uint8Array.forEach((byte) => (binary += String.fromCharCode(byte)));
        const base64 = btoa(binary);

        this.payload.pem = base64;
      };
    }
  }
}
