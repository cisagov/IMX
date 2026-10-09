import { Component, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import {
  faBan,
  faCheck,
  faPlay,
  faArrowLeft,
  faFileImport,
  faFileUpload,
  faAngleUp,
} from "@fortawesome/free-solid-svg-icons";
import { IdentifyStixService } from "./identify-stix/identify-stix.service";
import { MispStixService } from "@app/misp-stix-service/misp-stix.service";
import { StixService } from "@app/stix-service.service";
import { Bundle } from "../../models/bundle";
import { HttpHeaders } from "@angular/common/http";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { EnvService } from "@app/env-service/env.service";
import { toApiError } from "@app/types/api";
import { isStixObject } from "@app/types/stix";

@Component({
  selector: "app-copy-paste-dialog",
  templateUrl: "./copy-paste-dialog.component.html",
  styleUrls: ["./copy-paste-dialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class CopyPasteDialogComponent {
  faBan = faBan;
  faCheck = faCheck;
  faPlay = faPlay;
  faArrowLeft = faArrowLeft;
  faFileImport = faFileImport;
  faFileUpload = faFileUpload;
  faAngleUp = faAngleUp;

  textBody: string = "";
  mispBody: string = "";

  isParsed: boolean = false;
  isConfirm: boolean = false;
  selectAll: boolean = false;
  parsedObjects: any = {};
  allObjects: any[] = [];
  selectedObjects: any = {};
  showId: string = "";
  activeTab = "jsonViewer";
  isLoading: boolean = false;

  imxServerConnectionError: string = "";

  tab: string = "copy-paste";
  targetFile?: File;
  formData = new FormData();
  filePassword = "";

  selectedFile = undefined;
  selectedFiles: File[] = [];
  acceptFileTypes = [
    ".json",
    ".txt",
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
  acceptFileString = this.acceptFileTypes.join(",");

  tempBundle = new Bundle([]);
  disableParse = true;

  collapsedCategories: Set<string> = new Set();

  objects2DArray = [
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
    public activeModal: NgbActiveModal,
    private identifyStix: IdentifyStixService,
    private stixService: StixService,
    private announcementService: AnnouncementService,
    private envService: EnvService,
    private mispStix: MispStixService,
  ) {}

  onNoClick(): void {
    this.activeModal.dismiss();
  }

  onX(): void {
    this.activeModal.dismiss();
  }

  setTab(tab: string) {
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

  onBack(): void {
    if (this.isParsed && this.isConfirm) this.isConfirm = false;
    else if (this.isParsed) this.isParsed = false;
  }

  textBodyChange() {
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

  onFileChanged(event: Event) {
    if (!(event.target instanceof HTMLInputElement)) return;
    this.filePassword = "";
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

  async readFileAsText(currentFile: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const fileReader = new FileReader();
      fileReader.onload = () => resolve(String(fileReader.result ?? ""));
      fileReader.onerror = () => reject(fileReader.error ?? new Error("Unable to read the file."));
      fileReader.onabort = () => reject(new Error("File reading was cancelled."));
      fileReader.readAsText(currentFile, "UTF-8");
    });
  }

  async onParse(): Promise<void> {
    this.selectAll = false;
    this.parsedObjects = {};
    this.allObjects = [];
    this.selectedObjects = [];
    this.isParsed = false;
    this.isLoading = true;
    this.imxServerConnectionError = "";

    try {
      let result: unknown;
      switch (this.tab) {
        case "upload-file": {
          const current = this.selectedFiles[0];
          if (!current) throw new Error("Select a file to import.");
          const postfix = current.name.split(".").at(-1)?.toLowerCase();
          switch (postfix) {
            case "json":
            case "txt":
            case "csv":
            case "html":
            case "xml": {
              const text = await this.readFileAsText(current);
              result = await this.identifyStix.postIdentifyStix(text);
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

      const objects: unknown =
        typeof result === "object" && result !== null && "objects" in result
          ? result.objects
          : undefined;
      if (!Array.isArray(objects) || !objects.every(isStixObject)) {
        throw result ?? new Error("The import service returned no data.");
      }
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
      this.isParsed = true;
      this.updateSelectAll();
    } catch (error) {
      const details = toApiError(error);
      this.imxServerConnectionError = `Error code [${details.status}]: ${details.message}`;
      this.announcementService.show(
        "Error Importing STIX",
        this.imxServerConnectionError,
        "error",
        false,
      );
    } finally {
      this.filePassword = "";
      this.isLoading = false;
    }
  }

  onConfirm() {
    let temp = [];

    for (let id of this.selectedObjects) {
      for (let obj of this.allObjects) {
        if (id === obj.id) {
          temp.push(obj);
          break;
        }
      }
    }

    this.tempBundle = new Bundle(temp);

    this.isConfirm = true;
  }

  getStixPreview() {
    return this.tempBundle;
  }

  onAddToBundle(): void {
    this.activeModal.close({ selectedObjects: this.tempBundle });
  }

  updateSelectAll() {
    this.selectedObjects = [];

    if (this.selectAll === false) {
      for (let obj of this.allObjects) {
        this.selectedObjects.push(obj.id);
      }
    }

    if (this.selectAll === true) this.selectAll = false;
    else this.selectAll = true;
  }

  updateSelectedObjects(id: string) {
    let found = false;

    for (let i in this.selectedObjects) {
      if (this.selectedObjects[i] === id) {
        found = true;
        this.selectedObjects.splice(i, 1);
      }
    }

    if (!found) this.selectedObjects.push(id);
    if (this.allObjects.length === this.selectedObjects.length) {
      this.selectAll = true;
    } else {
      this.selectAll = false;
    }
  }

  getSelected(id: string) {
    return this.selectedObjects?.includes?.(id) ?? false;
  }

  toggleCategory(key: string) {
    if (this.collapsedCategories.has(key)) {
      this.collapsedCategories.delete(key);
    } else {
      this.collapsedCategories.add(key);
    }
  }

  isCategoryCollapsed(key: string): boolean {
    return this.collapsedCategories.has(key);
  }

  changeShow(id: string) {
    if (this.showId === id) {
      this.showId = "";
      return;
    }

    this.showId = id;
  }

  getComponentDisplay(component: any): string {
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

  headers = new HttpHeaders({
    "Content-Type": "application/json",
  });
}
