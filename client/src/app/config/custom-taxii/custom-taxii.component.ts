import { HttpClient, HttpHeaders } from "@angular/common/http";
import {
  Component,
  EventEmitter,
  Inject,
  OnInit,
  Output,
  ChangeDetectionStrategy,
} from "@angular/core";
import { MAT_DIALOG_DATA, MatDialogRef } from "@angular/material/dialog";
import {
  faArrowLeft,
  faBan,
  faFile,
  faSave,
  faSpinner,
  faTrash,
  faUser,
  faWaveSquare,
} from "@fortawesome/free-solid-svg-icons";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { EnvService } from "@app/env-service/env.service";
import { toApiError, type TaxiiSelection } from "../../types/api";

@Component({
  selector: "app-custom-taxii",
  templateUrl: "./custom-taxii.component.html",
  styleUrls: ["./custom-taxii.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class CustomTaxiiComponent implements OnInit {
  @Output("save") save: EventEmitter<any> = new EventEmitter();
  @Output("delete") delete: EventEmitter<any> = new EventEmitter();

  protected readonly faConnect = faWaveSquare;
  protected readonly faUser = faUser;
  protected readonly faBan = faBan;
  protected readonly faArrowLeft = faArrowLeft;
  protected readonly faFile = faFile;
  protected readonly faSave = faSave;
  protected readonly faTrash = faTrash;
  protected readonly faSpinner = faSpinner;

  protected connectionError: string = "";
  protected connectionErrorURL: string = "";

  protected isLoadingRoots = false;
  protected isLoading = false;
  protected isNewCustom: boolean;
  protected isValid = false;
  protected taxiiServer;
  protected userRoles = ["imx-user"];

  private customInfo!: {
    url: string;
    username: string;
    password: string;
    roles: string[];
  };

  private imxHeaders = new HttpHeaders();

  private customTaxiiArray;

  constructor(
    private envService: EnvService,
    private httpClient: HttpClient,
    private announcementService: AnnouncementService,
    public dialogRef: MatDialogRef<CustomTaxiiComponent>,
    @Inject(MAT_DIALOG_DATA) public data: {
      taxiiServer: TaxiiSelection;
      isNewCustom: boolean;
      customTaxiiArray: string[];
      id?: string;
    },
  ) {
    this.taxiiServer = data.taxiiServer;
    this.isNewCustom = data.isNewCustom;
    this.customTaxiiArray = data.customTaxiiArray;
    if (data.id)
      this.httpClient
        .get(`${this.envService.imxServerUrl}/taxii/${data.id}`, { headers: this.imxHeaders })
        .subscribe((resp: any) => {
          this.taxiiServer.url = resp.url;
          this.taxiiServer.password = resp.password;
          this.taxiiServer.username = resp.username;
        });
  }

  public ngOnInit(): void {
    this.customIsValid();
  }

  protected async checkConnection() {
    await this.envService.checkAuth("/config");

    this.isLoading = true;

    let urlArray = this.taxiiServer.url.split("/");
    let customUrl = "";
    if (urlArray.length >= 3) {
      customUrl = `${urlArray[0]}//${urlArray[2]}/taxii/${this.envService.getConfigObj("taxiiServer", "apiVersion")}/`;
    } else {
      console.debug("Custom Taxii URL may be invalid");
      customUrl = this.taxiiServer.url;
    }
    const getDiscoveryURL = `${customUrl}taxii2/`;

    const httpHeaders = new HttpHeaders()
      .set("Accept", "application/taxii+json;version=2.1")
      .set(
        "Authorization",
        `Basic ${btoa(this.taxiiServer.username + ":" + this.taxiiServer.password)}`,
      );

    this.httpClient.get(getDiscoveryURL, { headers: httpHeaders }).subscribe(
      (_data: any) => {
        this.isLoading = false;
        try {
          console.info("Connection was successful at ", getDiscoveryURL);

          this.saveInfo().then(() => {
            this.saveConfig();
            this.dialogRef.close();
          });
        } catch (cause) {
          const e = toApiError(cause);
          this.connectionError = `**Error Name: ${e.name} Error Message: ${e.message}**`;
          console.error("Error Name: " + e.name + " " + "Error Message: " + e.message);
          this.isLoadingRoots = false;
          return;
        }
      },
      (error) => {
        this.isLoading = false;
        let errMessage = `Error code [${error.status}]: Please double check the TAXII server information`;
        this.connectionErrorURL = error.url;
        this.connectionError = errMessage;
        this.isLoadingRoots = false;
        return;
      },
    );
  }

  protected closeCustomModal() {
    this.dialogRef.close();
  }

  protected customIsValid() {
    if (!this.taxiiServer.url || !this.taxiiServer.username || !this.taxiiServer.password)
      this.isValid = false;

    this.isValid = true;
  }

  protected deleteCustomTaxii() {
    const taxiiUrl = this.taxiiServer.url.replace("https://", "").replace("/", "");
    this.httpClient
      .delete(`${this.envService.imxServerUrl}/taxii-delete/${taxiiUrl}`, {
        headers: this.imxHeaders,
      })
      .subscribe(
        (_resp: any) => {
          localStorage.removeItem("customUrl");
          this.delete.emit(taxiiUrl);
          this.dialogRef.close();
          this.announcementService.show(
            "Custom TAXII Info Deleted",
            "Custom TAXII information has been successfully removed",
            "success",
            false,
          );
        },
        (_err) => {
          this.dialogRef.close();
          this.announcementService.show(
            "Custom TAXII Info Failed To Delete",
            "An error occurred while trying to remove custom TAXII information",
            "error",
            false,
          );
        },
      );
  }

  private saveConfig() {
    localStorage.setItem("customUrl", this.customInfo.url);
    this.save.emit(this.customInfo);
  }

  private async saveInfo() {
    return new Promise((resolve, reject) => {
      try {
        this.customInfo = {
          url: this.taxiiServer.url,
          username: this.taxiiServer.username,
          password: this.taxiiServer.password,
          roles: this.userRoles,
        };
        const taxiiUrl = this.taxiiServer.url.replace("https://", "").replace("/", "");
        this.httpClient
          .post(`${this.envService.imxServerUrl}/taxii/${taxiiUrl}`, this.customInfo, {
            headers: this.imxHeaders,
          })
          .subscribe(
            (_resp) => {
              if (!this.customTaxiiArray.includes(taxiiUrl)) this.customTaxiiArray.push(taxiiUrl);
              this.announcementService.show(
                "Successfully saved custom TAXII info",
                "IMX Server successfully saved custom TAXII Server information",
                "success",
                false,
              );
              resolve(true);
            },
            (error) => {
              console.error(error);
              reject(false);
            },
          );
      } catch (err) {
        console.error(err);
        this.announcementService.show(
          "Failed to save custom TAXII Info",
          "IMX Server failed to save custom TAXII Server information",
          "error",
          false,
        );
        reject(false);
      }
    });
  }
}
