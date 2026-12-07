import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  EventEmitter,
  Inject,
  OnInit,
  Output,
} from "@angular/core";
import {
  faAngleDoubleUp,
  faArrowLeft,
  faArrowRight,
  faBan,
  faDownload,
  faEdit,
  faExternalLinkAlt,
  faPlusSquare,
  faRetweet,
  faSave,
  faUpload,
} from "@fortawesome/free-solid-svg-icons";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { editor } from "monaco-editor";
import { AnnouncementService } from "../../announcement-service/announcement-service.service";
import { EnvService } from "../../env-service/env.service";
import { MispService } from "../../misp-service/misp.service";
import { MispStixService } from "../../misp-stix-service/misp-stix.service";
import { Bundle } from "../../models/bundle";
import { StixService } from "../../stix-service.service";
import { TaxiiService } from "../../taxii-service/taxii.service";
import { aisPublishRoots } from "../../types/ais";
import { PublishRoot } from "../../types/api";
import { MispEvent } from "../../types/misp";

@Component({
  selector: "app-publish-modal",
  templateUrl: "./publish-modal.component.html",
  styleUrls: [
    "../bundle.component.css",
    "../../dashboard/dashboard.component.css",
    "../../app.component.css",
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class PublishModalComponent implements OnInit {
  // Set by BundleComponent when opening the modal
  bundle!: Bundle;
  reportName = "";
  selectedAPIRoot: PublishRoot | null = null;
  // Publishing lives in BundleComponent so Guided UI can use it too; resolves true on success
  publish!: (reportName: string) => Promise<boolean>;

  // Actions that BundleComponent handles
  @Output() acsRequested = new EventEmitter<void>();
  @Output() saveRequested = new EventEmitter<void>();
  @Output() downloadRequested = new EventEmitter<void>();

  protected faEdit = faEdit;
  protected faAngleDoubleUp = faAngleDoubleUp;
  protected faSave = faSave;
  protected faDownload = faDownload;
  protected faUpload = faUpload;
  protected faPlusSquare = faPlusSquare;
  protected faBan = faBan;
  protected faArrowLeft = faArrowLeft;
  protected faArrowRight = faArrowRight;
  protected faRetweet = faRetweet;
  protected faExternalLink = faExternalLinkAlt;

  isPublishing: boolean = false;
  modalCurrentStep = 2; // Current step the modal is on prior to publishing
  modalStepCount = 3; // Max steps before publishing - corresponds to how many sections there are in the publish modal
  get AIS_COLLECTIONS(): PublishRoot[] {
    return aisPublishRoots(
      this.envService.getConfigObj("aisTaxiiProxy", "url"),
      this.envService.getConfigObj("aisTaxiiProxy", "roots"),
    );
  }
  required: { label: string; showInPopup: boolean }[] = [];
  apiRoots: PublishRoot[] = [];

  mispTitle = "";
  mispProducer = "imx";

  mispServers: { url: string; api?: string; configured?: boolean }[] = [];
  mispUrl = "";
  mispApi = "";
  saveMisp = false;

  expandMisp = false;
  publishMisp = false;
  loadingMisp = false;
  editorOptions: editor.IStandaloneEditorConstructionOptions = {
    theme: "vs",
    language: "json",
    minimap: {
      enabled: false,
    },
    readOnly: true,
    overviewRulerLanes: 0,
    automaticLayout: true,
    scrollBeyondLastLine: false,
    wordWrap: "on",
  };
  mispJson =
    'Fill in Report Title and Producer, then click "Convert" to convert STIX Bundle to MISP JSON';
  mispObj: { Event: MispEvent } | null = null;

  constructor(
    public readonly envService: EnvService,
    private readonly announcementService: AnnouncementService,
    public stixService: StixService,
    public mispStix: MispStixService,
    public taxiiService: TaxiiService,
    @Inject(DOCUMENT) private readonly document: any,
    private readonly mispService: MispService,
    public activeModal: NgbActiveModal,
  ) {}

  ngOnInit() {
    const required = this.taxiiService.required;

    let passesRequiredCheck = required.length === 0;
    if (!passesRequiredCheck) {
      passesRequiredCheck = this.requiredCheckAll(required, "init");
      if (!passesRequiredCheck) {
        this.modalCurrentStep = 0;
      }
    }
  }

  isNextDisabled(): boolean {
    // Checking TAXII Server Information
    if (this.modalCurrentStep === 2) {
      if (
        this.reportName === "" ||
        this.taxiiService.selectedApiRoot === "" ||
        this.taxiiService.selectedCollectionTitle === ""
      ) {
        return true;
      }
    } else if (this.modalCurrentStep === 0) {
      let result = !this.requiredCheckAll(this.taxiiService.required, "");
      return result;
    }
    return false;
  }

  requiredCheckAll(required: string[], when: string): boolean {
    if (when === "init") {
      this.required = [];
    }

    for (let field of required) {
      let result = this.requiredCheck(field);

      if (result === false) {
        if (when === "init") {
          this.required.push({ label: field, showInPopup: true });
        } else {
          return false;
        }
      }
    }

    if (when === "init" && this.required.length !== 0) {
      return false;
    }
    return true;
  }

  requiredCheck(field: string): boolean {
    if (field === "ACS Markings") {
      for (let object of this.bundle.objects) {
        if (object.type === "marking-definition" && object.extensions)
          if (object.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"])
            return true;
      }

      return false;
    }

    return true;
  }

  publishBundle(): void {
    this.isPublishing = true;

    this.publish(this.reportName).then((published) => {
      if (published) this.modalCurrentStep = 4;
    });
  }

  /**
   * Switch to MISP page
   */
  switchToMisp() {
    this.mispService
      .getMispServer()
      .then((resp: any) => {
        this.mispServers = resp;
        this.modalCurrentStep = 5;

        this.mispTitle = this.reportName;
        this.mispProducer = "imx";
        this.mispApi = "";
        this.mispUrl = "";
        this.saveMisp = false;

        this.publishMisp = true;
      })
      .catch((_err) => {
        this.mispServers = [];
        this.modalCurrentStep = 5;

        this.mispTitle = this.reportName;
        this.mispProducer = "imx";
        this.mispApi = "";
        this.mispUrl = "";
        this.saveMisp = false;

        this.publishMisp = true;
      });
  }

  openMispLink(event: Event) {
    event.stopPropagation();

    window.open(this.getMispEventUrl(), "_blank");
  }

  enableMispExport() {
    return (
      this.mispJson !=
      'Fill in Report Title and Producer, then click "Convert" to convert STIX Bundle to MISP JSON'
    );
  }

  convertStixToMisp() {
    this.loadingMisp = true;

    const data = {
      producer: this.mispProducer,
      title: this.reportName,
      bundle: this.bundle,
    };

    this.mispStix
      .stixToMisp(data)
      .then((resp) => {
        console.info(resp);
        this.mispJson = JSON.stringify(resp, null, 2);
        this.loadingMisp = false;
        this.expandMisp = false;
      })
      .catch((err) => {
        console.error(err);
        this.loadingMisp = false;
        this.expandMisp = false;
        this.announcementService.show(
          "Failed to convert to MISP",
          `Unexpected error occurred while trying to convert STIX to MISP. Error: ${err.error?.message ? err.error.message : err.message}`,
          "error",
          false,
        );
      });
  }

  toggleMisp() {
    this.expandMisp = !this.expandMisp;
  }

  downloadMisp() {
    this.loadingMisp = true;
    const a = this.document.createElement("a");
    const file = new Blob([this.mispJson], { type: "application/json" });
    a.href = URL.createObjectURL(file);

    a.download = this.mispTitle + "_" + this.mispProducer + ".json";

    setTimeout(() => {
      a.click();
      this.loadingMisp = false;
    }, 400);
  }

  submitMisp() {
    this.modalCurrentStep = 6;
  }

  hasMispCredentials(): boolean {
    const withoutTrailingSlashes = (url: string) => {
      let end = url.length;
      while (end > 0 && url[end - 1] === "/") end--;
      return url.slice(0, end);
    };
    const selectedUrl = withoutTrailingSlashes(this.mispUrl);
    return (
      Boolean(this.mispApi) ||
      this.mispServers.some(
        (server) =>
          server.configured === true && withoutTrailingSlashes(server.url) === selectedUrl,
      )
    );
  }

  exportMisp() {
    this.loadingMisp = true;

    this.mispService
      .exportMisp(
        this.mispUrl.endsWith("/") ? this.mispUrl : this.mispUrl + "/",
        this.mispApi,
        this.mispJson,
        this.mispTitle,
      )
      .then((resp: any) => {
        if (this.saveMisp && this.mispApi) {
          this.mispService.postMispServer(this.mispUrl, this.mispApi).then((_resp2: any) => {
            this.loadingMisp = false;
            this.expandMisp = false;
            this.modalCurrentStep = 7;
            this.mispJson = JSON.stringify(resp, null, 2);
            this.mispObj = resp;
          });
        } else {
          this.loadingMisp = false;
          this.expandMisp = false;
          this.modalCurrentStep = 7;
          this.mispJson = JSON.stringify(resp, null, 2);
          this.mispObj = resp;
        }
      })
      .catch((err: any) => {
        console.error(err);
        this.announcementService.show(
          "Failed to submit to MISP",
          `Unexpected error occurred while submitting to MISP. Error: ${err.error?.message ? err.error.message : err.message}`,
          "error",
          false,
        );
        this.loadingMisp = false;
        this.expandMisp = false;
      });
  }

  getMispEventUrl() {
    if (!this.mispObj?.Event) return "";
    if (this.mispUrl.endsWith("/")) return `${this.mispUrl}events/view/${this.mispObj["Event"].id}`;
    else return `${this.mispUrl}/events/view/${this.mispObj["Event"].id}`;
  }

  increaseCurrentStep() {
    if (this.stixService.publishToA1) {
      this.modalCurrentStep = this.modalCurrentStep + 2;
      return;
    }
    if (this.modalCurrentStep == 1) {
      this.apiRootsPublishTo();
    }
    this.modalCurrentStep = this.modalCurrentStep + 1;
  }

  decreaseCurrentStep() {
    if (this.stixService.publishToA1) {
      this.modalCurrentStep = this.modalCurrentStep - 2;
      return;
    }

    if (this.publishMisp) {
      if (this.modalCurrentStep == 5) {
        this.modalCurrentStep = 2;
        this.publishMisp = false;
        this.loadingMisp = false;
        this.expandMisp = false;
        this.mispTitle = this.reportName;
        this.mispProducer = "imx";
        this.mispUrl = "";
        this.saveMisp = false;
        this.mispApi = "";
        this.mispJson =
          'Fill in Report Title and Producer, then click "Convert" to convert STIX Bundle to MISP JSON';
        this.mispObj = null;
      } else if (this.modalCurrentStep == 6) {
        this.modalCurrentStep -= 1;
        this.loadingMisp = false;
        this.expandMisp = false;
      } else if (this.modalCurrentStep == 7) {
        this.modalCurrentStep = 5;
        this.loadingMisp = false;
        this.expandMisp = false;
        this.mispTitle = this.reportName;
        this.mispProducer = "imx";
        this.mispUrl = "";
        this.saveMisp = false;
        this.mispApi = "";
        this.mispJson =
          'Fill in Report Title and Producer, then click "Convert" to convert STIX Bundle to MISP JSON';
        this.mispObj = null;
      }
      return;
    }

    this.modalCurrentStep = this.modalCurrentStep - 1;
  }

  apiRootsPublishTo() {
    if (this.taxiiService.selectedTaxiiServer === "ais2") {
      this.apiRoots = this.AIS_COLLECTIONS.filter((root) =>
        root.collections.some((collection) => collection.can_write),
      );
      return this.apiRoots;
    }
    this.stixService.apiRoots2 = this.stixService.apiRoots2.filter(
      (item, pos, roots) => roots.indexOf(item) === pos,
    );

    this.apiRoots = this.stixService.apiRoots2.filter((r) =>
      r.collections.some((c) => c.can_write),
    );

    return this.apiRoots;
  }

  selectMisp(misp: any) {
    this.mispUrl = misp.url;
    this.mispApi = misp.api;
  }
}
