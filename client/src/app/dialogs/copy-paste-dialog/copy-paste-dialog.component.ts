import { Component, ChangeDetectionStrategy, OnDestroy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import {
  faBan,
  faCheck,
  faPlay,
  faArrowLeft,
  faFileImport,
  faFileUpload,
  faAngleUp,
  faCheckCircle,
  faExclamationTriangle,
} from "@fortawesome/free-solid-svg-icons";
import { IdentifyStixService } from "./identify-stix/identify-stix.service";
import { MispStixService } from "@app/misp-stix-service/misp-stix.service";
import { StixService } from "@app/stix-service.service";
import { Bundle } from "../../models/bundle";
import { HttpHeaders } from "@angular/common/http";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { EnvService } from "@app/env-service/env.service";
import { toApiError } from "@app/types/api";
import { isStixObject, type StixObject } from "@app/types/stix";

@Component({
  selector: "app-copy-paste-dialog",
  templateUrl: "./copy-paste-dialog.component.html",
  styleUrls: ["./copy-paste-dialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class CopyPasteDialogComponent implements OnDestroy {
  protected readonly faBan = faBan;
  protected readonly faCheck = faCheck;
  protected readonly faPlay = faPlay;
  protected readonly faArrowLeft = faArrowLeft;
  protected readonly faFileImport = faFileImport;
  protected readonly faFileUpload = faFileUpload;
  protected readonly faAngleUp = faAngleUp;
  protected readonly faCheckCircle = faCheckCircle;
  protected readonly faExclamationTriangle = faExclamationTriangle;

  protected textBody: string = "";
  protected mispBody: string = "";

  protected isParsed: boolean = false;
  protected isConfirm: boolean = false;
  protected selectAll: boolean = false;
  protected parsedObjects: Record<string, StixObject[]> = {};
  private allObjects: StixObject[] = [];
  private selectedObjects = new Set<string>();
  protected showId: string = "";
  protected activeTab = "jsonViewer";
  protected isLoading: boolean = false;

  private imxServerConnectionError: string = "";

  protected tab: string = "copy-paste";
  protected targetFile?: File;
  private formData = new FormData();
  protected filePassword = "";
  protected passwordRequired = false;

  protected selectedFile: File | undefined = undefined;
  private selectedFiles: File[] = [];
  private readonly acceptFileTypes = [
    ".json",
    ".txt",
    ".log",
    ".xml",
    ".html",
    ".csv",
    ".pdf",
    ".doc",
    ".docx",
    ".xls",
    ".xlsx",
    ".rtf",
  ];
  protected readonly acceptFileString = this.acceptFileTypes.join(",");
  protected uploadMessage = "";
  protected uploadError = "";
  protected largeResult: {
    fileName: string;
    total: number;
    counts: [string, number][];
    blob: Blob;
  } | null = null;
  protected readonly maxObjects = IdentifyStixService.MAX_OBJECTS;
  protected parseProgress: number | null = null;
  private parseAbort: AbortController | null = null;

  private tempBundle = new Bundle([]);
  protected disableParse = true;

  private readonly collapsedCategories: Set<string> = new Set();

  protected readonly objects2DArray = [
    ["artifact", "Artifact"],
    ["autonomous-system", "Autonomous System"],
    ["directory", "Directory"],
    ["domain-name", "Domain Name"],
    ["email-addr", "Email Address"],
    ["file", "File"],
    ["grouping", "Grouping"],
    ["identity", "Identity"],
    ["indicator", "Indicator"],
    ["ipv4-addr", "IPv4 Address"],
    ["ipv6-addr", "IPv6 Address"],
    ["mac-addr", "Mac Address"],
    ["observed-data", "Observed Data"],
    ["process", "Process"],
    ["url", "URL"],
    ["vulnerability", "Vulnerability"],
    ["windows-registry-key", "Windows Registry Key"],
  ];

  constructor(
    private readonly activeModal: NgbActiveModal,
    private readonly identifyStix: IdentifyStixService,
    private readonly stixService: StixService,
    private readonly announcementService: AnnouncementService,
    private readonly envService: EnvService,
    private readonly mispStix: MispStixService,
  ) {}

  protected get maxTextMb(): number {
    return Math.floor(this.identifyStix.maxTextBytes / (1024 * 1024));
  }

  protected get maxBinaryMb(): number {
    return Math.floor(this.identifyStix.maxBinaryBytes / (1024 * 1024));
  }

  public ngOnDestroy(): void {
    this.parseAbort?.abort();
  }

  private onNoClick(): void {
    this.activeModal.dismiss();
  }

  protected onX(): void {
    this.activeModal.dismiss();
  }

  protected setTab(tab: string): void {
    this.tab = tab;
    if (tab !== "upload-file") this.filePassword = "";

    switch (this.tab) {
      case "copy-paste":
        if (this.textBody === "") {
          this.disableParse = true;
          break;
        }

        this.disableParse = false;
        break;
      case "misp-stix":
        if (this.mispBody === "") {
          this.disableParse = true;
          break;
        }

        this.disableParse = false;
        break;
      case "upload-file":
        if (this.selectedFiles.length === 0) {
          this.disableParse = true;
          break;
        }

        this.disableParse = false;
        break;
      default:
        this.disableParse = false;
    }
  }

  protected onBack(): void {
    if (this.isParsed && this.isConfirm) this.isConfirm = false;
    else if (this.isParsed) this.isParsed = false;
  }

  protected textBodyChange(): void {
    switch (this.tab) {
      case "copy-paste":
        if (this.textBody === "") {
          this.disableParse = true;
          break;
        }

        this.disableParse = false;
        break;
      case "misp-stix":
        if (this.mispBody === "") {
          this.disableParse = true;
          break;
        }

        this.disableParse = false;
        break;
    }
    if (this.textBody === "" && this.mispBody === "") {
      this.disableParse = true;
    } else {
      this.disableParse = false;
    }
  }

  protected onFileChanged(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    this.filePassword = "";
    this.passwordRequired = false;
    this.uploadMessage = "";
    this.uploadError = "";
    this.largeResult = null;

    const file = event.target.files?.[0];
    const sizeError = file ? this.identifyStix.validateUploadSize(file) : null;
    if (sizeError) {
      this.uploadError = sizeError;
      event.target.value = "";
      this.selectedFile = undefined;
      this.selectedFiles = [];
      this.targetFile = undefined;
      this.formData = new FormData();
      this.disableParse = true;
      return;
    }

    this.selectedFiles = Array.from(event.target.files ?? []);
    this.targetFile = this.selectedFiles[0];

    this.formData = new FormData();
    if (this.targetFile) this.formData.append("file", this.targetFile, this.targetFile.name);

    if (this.selectedFiles.length === 0) {
      this.disableParse = true;
    } else {
      this.disableParse = false;
    }
  }

  protected async onParse(): Promise<void> {
    this.selectAll = false;
    this.parsedObjects = {};
    this.allObjects = [];
    this.selectedObjects = new Set<string>();
    this.largeResult = null;
    this.isParsed = false;
    this.isLoading = true;
    this.imxServerConnectionError = "";

    try {
      let result: any;
      switch (this.tab) {
        case "upload-file": {
          const current = this.selectedFiles[0];
          if (!current) throw new Error("Select a file to import.");
          const postfix = current.name.split(".").at(-1)?.toLowerCase();

          this.uploadMessage = "";
          this.uploadError = this.identifyStix.validateUploadSize(current) || "";
          if (this.uploadError) return;

          switch (postfix) {
            case "json":
            case "txt":
            case "log":
            case "csv":
            case "html":
            case "xml": {
              this.parseProgress = 0;
              this.parseAbort = new AbortController();
              result = await this.identifyStix.postIdentifyStixChunked(
                current,
                (p) => (this.parseProgress = p),
                this.parseAbort.signal,
                true,
              );
              if (result?.aborted) return;
              if (result?.overLimit) {
                this.showLargeResult(result.iocsByType, current.name);
                return;
              }
              break;
            }
            case "pdf":
            case "docx":
            case "doc":
            case "xls":
            case "xlsx":
            case "rtf":
              result = await this.identifyStix.postIdentifyStixFile(
                this.formData,
                current.name,
                this.filePassword || undefined,
              );
              if (result?.objects?.length > IdentifyStixService.MAX_OBJECTS) {
                this.showLargeResult(
                  this.identifyStix.groupIocsByType(result.objects),
                  current.name,
                );
                return;
              }
              break;
            default:
              throw new Error("Select a supported file type to import.");
          }
          break;
        }
        case "copy-paste":
          result = await this.identifyStix.postIdentifyStix(this.textBody);
          break;
        case "misp-stix": {
          const parsedBody: unknown = JSON.parse(this.mispBody);
          const response: unknown =
            typeof parsedBody === "object" && parsedBody !== null && "response" in parsedBody
              ? parsedBody.response
              : undefined;
          const misp =
            Array.isArray(response) && response.length > 0
              ? JSON.stringify(response[0])
              : this.mispBody;
          result = await this.mispStix.mispToStix(misp);
          break;
        }
        default:
          throw new Error("Select an import source.");
      }

      const parsed: unknown =
        typeof result === "object" && result !== null && "objects" in result
          ? result.objects
          : undefined;
      if (!Array.isArray(parsed) || !parsed.every(isStixObject)) {
        throw result ?? new Error("The import service returned no data.");
      }
      const objects = this.tab !== "misp-stix" ? this.identifyStix.dedupeObjects(parsed) : parsed;
      for (const object of objects) {
        this.allObjects.push(object);
        (this.parsedObjects[object.type] ??= []).push(object);
        if (!this.objects2DArray.some(([type]) => type === object.type)) {
          const label = object.type
            .split("-")
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
            .join(" ");
          this.objects2DArray.push([object.type, label]);
        }
      }
      if (this.tab === "upload-file") {
        const count = objects.length;
        this.uploadMessage = `Parsed ${count} indicator${count !== 1 ? "s" : ""} from ${this.targetFile?.name}`;
      }

      this.isParsed = true;
      this.updateSelectAll();
    } catch (error) {
      const details = toApiError(error);
      if (this.tab === "upload-file" && IdentifyStixService.isPasswordError(details.message)) {
        this.passwordRequired = true;
      }
      this.imxServerConnectionError = `Error code [${details.status}]: ${details.message}`;
      this.announcementService.show(
        "Error Importing STIX",
        this.imxServerConnectionError,
        "error",
        false,
      );
    } finally {
      this.filePassword = "";
      this.parseProgress = null;
      this.isLoading = false;
    }
  }

  private showLargeResult(iocsByType: Map<string, Map<string, any>>, sourceName: string): void {
    const counts: [string, number][] = [...iocsByType].map(([type, entries]) => [
      type,
      entries.size,
    ]);
    this.largeResult = {
      fileName: `${sourceName.replace(/\.[^.]+$/, "")}-iocs.json`,
      total: counts.reduce((sum, [, count]) => sum + count, 0),
      counts,
      blob: this.identifyStix.buildIocJson(iocsByType, sourceName),
    };
    this.downloadLargeResult();
  }

  protected downloadLargeResult(): void {
    if (!this.largeResult) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(this.largeResult.blob);
    a.download = this.largeResult.fileName;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  protected getTypeLabel(type: string): string {
    const match = this.objects2DArray.find((map) => map[0] === type);
    return match ? match[1] : type;
  }

  protected onConfirm(): void {
    let temp = this.allObjects.filter((obj) => this.selectedObjects.has(obj.id));

    this.tempBundle = new Bundle(temp);

    this.isConfirm = true;
  }

  protected getStixPreview(): Bundle {
    return this.tempBundle;
  }

  protected onAddToBundle(): void {
    this.activeModal.close({ selectedObjects: this.tempBundle });
  }

  protected updateSelectAll(): void {
    this.selectedObjects = new Set<string>();

    if (this.selectAll === false) {
      for (let obj of this.allObjects) {
        this.selectedObjects.add(obj.id);
      }
    }

    if (this.selectAll === true) this.selectAll = false;
    else this.selectAll = true;
  }

  protected updateSelectedObjects(id: string): void {
    if (this.selectedObjects.has(id)) this.selectedObjects.delete(id);
    else this.selectedObjects.add(id);

    if (this.allObjects.length === this.selectedObjects.size) {
      this.selectAll = true;
    } else {
      this.selectAll = false;
    }
  }

  protected getSelected(id: string): boolean {
    return this.selectedObjects.has(id);
  }

  protected isCategorySelected(type: string): boolean {
    return this.parsedObjects[type].every((obj) => this.selectedObjects.has(obj.id));
  }

  protected toggleCategorySelection(type: string): void {
    const select = !this.isCategorySelected(type);
    for (let obj of this.parsedObjects[type]) {
      if (select) this.selectedObjects.add(obj.id);
      else this.selectedObjects.delete(obj.id);
    }

    this.selectAll = this.allObjects.length === this.selectedObjects.size;
  }

  protected toggleCategory(key: string): void {
    if (this.collapsedCategories.has(key)) {
      this.collapsedCategories.delete(key);
    } else {
      this.collapsedCategories.add(key);
    }
  }

  protected isCategoryCollapsed(key: string): boolean {
    return this.collapsedCategories.has(key);
  }

  protected changeShow(id: string): void {
    if (this.showId === id) {
      this.showId = "";
      return;
    }

    this.showId = id;
  }

  protected getComponentDisplay(component: any): string {
    if (component.type) {
      let componentDisplay = "";
      switch (component.type) {
        case "indicator": {
          componentDisplay = component.name || component.pattern || component.id;
          break;
        }
        case "malware-analysis":
        case "observed-data": {
          componentDisplay = component.id;
          break;
        }
        case "artifact": {
          if (component.payload_bin) componentDisplay = component.payload_bin;
          else componentDisplay = component.url;
          break;
        }
        case "autonomous-system": {
          componentDisplay = `${component.number} ${component.name ? "(" + component.name + ")" : ""}`;
          break;
        }
        case "directory": {
          componentDisplay = component.path;
          break;
        }
        case "email-message": {
          componentDisplay = `${component.subject ? component.subject : `No Subject Included: (${component.id})`}`;
          break;
        }
        case "grouping":
        case "identity": {
          if (component.name) componentDisplay = component.name;
          break;
        }

        case "file": {
          if (component.name) componentDisplay = component.name;
          else if (component.hashes)
            componentDisplay = `${Object.keys(component.hashes)[0]}: ${component.hashes[Object.keys(component.hashes)[0]]}`;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "domain-name":
        case "email-addr":
        case "url":
        case "ipv4-addr":
        case "ipv6-addr":
        case "mac-addr": {
          componentDisplay = component.value;
          break;
        }
        case "mutex":
        case "software": {
          componentDisplay = component.name;
          break;
        }
        case "process": {
          if (component.pid) componentDisplay = component.pid;
          else if (component.cwd) componentDisplay = component.cwd;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "relationship": {
          if (component.source_ref && component.target_ref) {
            let sourceRefObject = this.stixService.bundle.objects.filter(
                (obj) => obj.id === component.source_ref,
              ),
              targetRefObject = this.stixService.bundle.objects.filter(
                (obj) => obj.id === component.target_ref,
              );
            if (sourceRefObject.length > 0 && targetRefObject.length > 0)
              componentDisplay = `${this.getComponentDisplay(sourceRefObject[0])} -> ${this.getComponentDisplay(targetRefObject[0])}`;
            else componentDisplay = `<NO NAME> (${component.id})`;
          } else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "user-account": {
          if (component.user_id) componentDisplay = component.user_id;
          else if (component.account_login) componentDisplay = component.account_login;
          else if (component.display_name) componentDisplay = component.display_name;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "windows-registry-key": {
          if (component.key) componentDisplay = component.key;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "x509-certificate": {
          if (component.subject) componentDisplay = component.subject;
          else if (component.serial_number) componentDisplay = component.serial_number;
          else if (component.hashes)
            componentDisplay = `${Object.keys(component.hashes)[0]}: ${component.hashes[Object.keys(component.hashes)[0]]}`;
          else if (component.issuer) componentDisplay = component.issuer;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        default:
          return component.name ? component.name : `<NO NAME> (${component.id})`;
      }

      return componentDisplay;
    } else return component.name ? component.name : "<NO NAME>";
  }

  private readonly headers = new HttpHeaders({
    "Content-Type": "application/json",
  });
}
