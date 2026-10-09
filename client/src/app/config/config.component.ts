import { HttpClient, HttpHeaders } from "@angular/common/http";
import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { MatDialog, MatDialogRef } from "@angular/material/dialog";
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
import { EnvService } from "../env-service/env.service";
import { StixService } from "../stix-service.service";
import { TaxiiService } from "../taxii-service/taxii.service";
import { CustomTaxiiComponent } from "./custom-taxii/custom-taxii.component";

@Component({
  selector: "app-config",
  templateUrl: "./config.component.html",
  styleUrls: ["./config.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ConfigComponent implements OnInit {
  protected readonly faConnect = faWaveSquare;
  protected readonly faUser = faUser;
  protected readonly faBan = faBan;
  protected readonly faArrowLeft = faArrowLeft;
  protected readonly faFile = faFile;
  protected readonly faSave = faSave;
  protected readonly faTrash = faTrash;
  protected readonly faSpinner = faSpinner;

  protected selectedTarget: string = "";

  protected customTaxiiArray: string[] = [];
  private customTaxiiRef!: MatDialogRef<CustomTaxiiComponent>;

  constructor(
    protected readonly envService: EnvService,
    protected readonly stixService: StixService,
    protected readonly taxiiService: TaxiiService,
    private readonly customTaxii: MatDialog,
    private readonly httpClient: HttpClient,
  ) {}

  public async ngOnInit(): Promise<void> {
    this.selectedTarget = this.taxiiService.getSelectedTaxiiServer();
  }

  /**
   * Connects to selected TAXII Server
   * @param target name of the TAXII Server to connect to
   */
  protected connect() {
    this.taxiiService.connect(this.selectedTarget);
  }

  protected openCustomTaxiiModal(id: string | null = null) {
    if (id === "") return;

    if (id !== null) {
      this.customTaxiiRef = this.customTaxii.open(CustomTaxiiComponent, {
        data: {
          taxiiServer: this.customTaxiiArray,
          id: id,
          isNewCustom: false,
          customTaxiiArray: this.customTaxiiArray,
        },
        minHeight: "200px",
        maxHeight: "70vh",
        width: `${window.innerWidth / 1.5}px`,
        panelClass: "custom-taxii-dialog",
        position: {
          top: "100px",
        },
      });

      this.customTaxiiRef.componentInstance.delete.subscribe((taxiiUrl) => {
        this.customTaxiiArray = this.customTaxiiArray.filter((elem) => elem !== taxiiUrl);
      });
    } else {
      this.customTaxiiRef = this.customTaxii.open(CustomTaxiiComponent, {
        data: {
          taxiiServer: this.customTaxiiArray,
          isNewCustom: true,
          customTaxiiArray: this.customTaxiiArray,
        },
        minHeight: "200px",
        maxHeight: "70vh",
        width: `${window.innerWidth / 1.5}px`,
        panelClass: "custom-taxii-dialog",
        position: {
          top: "100px",
        },
      });
    }
  }

  /**
   * Switch selected TAXII Server
   * @param target name of the TAXII Server selected
   */
  protected switchTarget(target: string) {
    this.selectedTarget = target;
  }

  private retrieveCustomInfo() {
    const httpHeaders = new HttpHeaders();

    this.httpClient
      .get(`${this.envService.imxServerUrl}/taxii/custom`, { headers: httpHeaders })
      .subscribe((resp: any) => {
        resp?.hits?.hits.forEach((elem: { _id: string }) => this.customTaxiiArray.push(elem._id));
      });
  }
}
