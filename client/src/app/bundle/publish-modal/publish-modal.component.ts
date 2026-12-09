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
import { MispEvent, MispServer } from "../../types/misp";

@Component({
  selector: "app-publish-modal",
  templateUrl: "./publish-modal.component.html",
  styleUrls: ["../bundle.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class PublishModalComponent implements OnInit {
  public bundle!: Bundle;
  public reportName: string = "";
  public selectedAPIRoot: PublishRoot | null = null;
  public publish!: (reportName: string) => Promise<boolean>;

  @Output() public readonly acsRequested = new EventEmitter<void>();
  @Output() public readonly saveRequested = new EventEmitter<void>();
  @Output() public readonly downloadRequested = new EventEmitter<void>();

  protected readonly faEdit = faEdit;
  protected readonly faAngleDoubleUp = faAngleDoubleUp;
  protected readonly faSave = faSave;
  protected readonly faDownload = faDownload;
  protected readonly faUpload = faUpload;
  protected readonly faPlusSquare = faPlusSquare;
  protected readonly faBan = faBan;
  protected readonly faArrowLeft = faArrowLeft;
  protected readonly faArrowRight = faArrowRight;
  protected readonly faRetweet = faRetweet;
  protected readonly faExternalLink = faExternalLinkAlt;

  protected isPublishing: boolean = false;
  protected modalCurrentStep: number = 2;
  protected readonly modalStepCount: number = 3;
  private get AIS_COLLECTIONS(): PublishRoot[] {
    return aisPublishRoots(
      this.envService.getConfigObj("aisTaxiiProxy", "url"),
      this.envService.getConfigObj("aisTaxiiProxy", "roots"),
    );
  }
  protected required: { label: string; showInPopup: boolean }[] = [];
  private apiRoots: PublishRoot[] = [];

  protected mispTitle: string = "";
  protected mispProducer: string = "imx";

  protected mispServers: MispServer[] = [];
  protected mispUrl: string = "";
  protected mispApi: string = "";
  protected saveMisp: boolean = false;

  protected expandMisp: boolean = false;
  protected publishMisp: boolean = false;
  protected loadingMisp: boolean = false;
  protected readonly editorOptions: editor.IStandaloneEditorConstructionOptions = {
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
  protected mispJson: string =
    'Fill in Report Title and Producer, then click "Convert" to convert STIX Bundle to MISP JSON';
  protected mispObj: { Event: MispEvent } | null = null;

  constructor(
    private readonly envService: EnvService,
    private readonly announcementService: AnnouncementService,
    protected readonly stixService: StixService,
    private readonly mispStix: MispStixService,
    protected readonly taxiiService: TaxiiService,
    @Inject(DOCUMENT) private readonly document: Document,
    private readonly mispService: MispService,
    protected readonly activeModal: NgbActiveModal,
  ) {}

  public ngOnInit(): void {
    const required = this.taxiiService.required;

    let passesRequiredCheck = required.length === 0;
    if (!passesRequiredCheck) {
      passesRequiredCheck = this.requiredCheckAll(required, "init");
      if (!passesRequiredCheck) {
        this.modalCurrentStep = 0;
      }
    }
  }

  protected isNextDisabled(): boolean {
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

  private requiredCheckAll(required: string[], when: string): boolean {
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

  private requiredCheck(field: string): boolean {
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

  protected publishBundle(): void {
    this.isPublishing = true;

    this.publish(this.reportName).then((published) => {
      if (published) this.modalCurrentStep = 4;
    });
  }

  /**
   * Switch to MISP page
   */
  protected switchToMisp(): void {
    this.mispService
      .getMispServer()
      .then((resp) => {
        this.mispServers = resp as MispServer[];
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

  protected openMispLink(event: Event): void {
    event.stopPropagation();

    window.open(this.getMispEventUrl(), "_blank");
  }

  protected enableMispExport(): boolean {
    return (
      this.mispJson !=
      'Fill in Report Title and Producer, then click "Convert" to convert STIX Bundle to MISP JSON'
    );
  }

  protected convertStixToMisp(): void {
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

  protected toggleMisp(): void {
    this.expandMisp = !this.expandMisp;
  }

  protected downloadMisp(): void {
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

  protected submitMisp(): void {
    this.modalCurrentStep = 6;
  }

  protected hasMispCredentials(): boolean {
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

  protected exportMisp(): void {
    this.loadingMisp = true;

    this.mispService
      .exportMisp(
        this.mispUrl.endsWith("/") ? this.mispUrl : this.mispUrl + "/",
        this.mispApi,
        this.mispJson,
        this.mispTitle,
      )
      .then((resp) => {
        if (this.saveMisp && this.mispApi) {
          this.mispService.postMispServer(this.mispUrl, this.mispApi).then(() => {
            this.loadingMisp = false;
            this.expandMisp = false;
            this.modalCurrentStep = 7;
            this.mispJson = JSON.stringify(resp, null, 2);
            this.mispObj = resp as { Event: MispEvent };
          });
        } else {
          this.loadingMisp = false;
          this.expandMisp = false;
          this.modalCurrentStep = 7;
          this.mispJson = JSON.stringify(resp, null, 2);
          this.mispObj = resp as { Event: MispEvent };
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

  private getMispEventUrl(): string {
    if (!this.mispObj?.Event) return "";
    if (this.mispUrl.endsWith("/")) return `${this.mispUrl}events/view/${this.mispObj["Event"].id}`;
    else return `${this.mispUrl}/events/view/${this.mispObj["Event"].id}`;
  }

  protected increaseCurrentStep(): void {
    if (this.stixService.publishToA1) {
      this.modalCurrentStep = this.modalCurrentStep + 2;
      return;
    }
    if (this.modalCurrentStep == 1) {
      this.apiRootsPublishTo();
    }
    this.modalCurrentStep = this.modalCurrentStep + 1;
  }

  protected decreaseCurrentStep(): void {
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

  private apiRootsPublishTo(): PublishRoot[] {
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

  protected selectMisp(misp: MispServer): void {
    this.mispUrl = misp.url;
    this.mispApi = misp.api ?? "";
  }
}
