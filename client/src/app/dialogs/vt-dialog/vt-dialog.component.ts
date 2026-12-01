import type { StixObject } from "../../types/stix";
import {
  Component,
  OnInit,
  Inject,
  Optional,
  Input,
  Output,
  EventEmitter,
  ChangeDetectionStrategy,
} from "@angular/core";
import { MatDialogRef, MAT_DIALOG_DATA } from "@angular/material/dialog";
import {
  faBan,
  faCheck,
  faPlay,
  faArrowLeft,
  faFileImport,
  faFileUpload,
  faExclamationTriangle,
  faCheckCircle,
} from "@fortawesome/free-solid-svg-icons";
import { IdentifyStixService } from "../copy-paste-dialog/identify-stix/identify-stix.service";
import { VtSearchService } from "../vt-dialog/vt-search/vt-search.service";
import { VtStixFactoryService } from "./vt-stix-factory.service";
import { StixService } from "@app/stix-service.service";
import { Bundle } from "../../models/bundle";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { EnvService } from "@app/env-service/env.service";
import { v4 } from "uuid";
import { toApiError } from "@app/types/api";
import {
  GroupSelectState,
  IndicatorGroup,
  IndicatorType,
  RelationConfig,
  RelationKey,
  RelationKind,
  RelationState,
  ResultKind,
  StixTypeGroup,
  VtDialogCache,
  VtDomainResult,
  VtDomainSearchResult,
  VtHashResult,
  VtHashSearchResult,
  VtIpResult,
  VtIpSearchResult,
  VtRelationSearchResult,
  VtUrlResult,
  VtUrlSearchResult,
} from "./vt-dialog.types";
import {
  buildIntelSummaryText,
  cleanFilenames,
  detectIpType,
  getSigmaRules,
  getUrlDetectionResults,
  getUrlHostname,
  getUrlSubmittedHost,
  indicatorTypeBadge,
  indicatorTypeBadgeClass,
  isIpHostedUrl,
  validateAndClassifyInputs,
} from "./vt-dialog.utils";
import { VtHashResultComponent } from "./results/vt-hash-result/vt-hash-result.component";
import { VtIpResultComponent } from "./results/vt-ip-result/vt-ip-result.component";
import { VtDomainResultComponent } from "./results/vt-domain-result/vt-domain-result.component";
import { VtUrlResultComponent } from "./results/vt-url-result/vt-url-result.component";
import { VtStixObjectsComponent } from "./vt-stix-objects/vt-stix-objects.component";

export interface VtDataInput {}

@Component({
  selector: "app-vt-dialog",
  imports: [
    CommonModule,
    FormsModule,
    FontAwesomeModule,
    VtHashResultComponent,
    VtIpResultComponent,
    VtDomainResultComponent,
    VtUrlResultComponent,
    VtStixObjectsComponent,
  ],
  templateUrl: "./vt-dialog.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ["./vt-dialog.component.css", "./results/vt-results.css"],
})
export class VtDialogComponent implements OnInit {
  @Input() mode: "standalone" | "embedded" = "standalone";
  @Input() preloadIndicator: string = "";
  @Input() preloadType: "hash" | "ip" | "domain" | "url" | null = null;
  @Input() cachedData: VtDialogCache | null = null;
  @Output() stixObjectsSelected = new EventEmitter<StixObject[]>();
  @Output() vtDataLoaded = new EventEmitter<VtDialogCache>();

  protected readonly faBan = faBan;
  protected readonly faCheck = faCheck;
  protected readonly faPlay = faPlay;
  protected readonly faArrowLeft = faArrowLeft;
  protected readonly faFileImport = faFileImport;
  protected readonly faFileUpload = faFileUpload;
  protected readonly faExclamationTriangle = faExclamationTriangle;
  protected readonly faCheckCircle = faCheckCircle;

  protected textBody: string = "";
  private readonly linesMax = 100;

  protected isParsed: boolean = false;
  protected isConfirm: boolean = false;
  protected selectAll: boolean = false;
  private parsedObjects: Record<string, StixObject[]> = {};
  private allObjects: StixObject[] = [];
  protected selectedObjects: string[] = [];
  protected activeTab = "jsonViewer";
  protected isLoading: boolean = false;
  protected isExtracting: boolean = false;
  protected extractionMessage: string = "";
  protected extractionError: string = "";
  protected extractProgress: number | null = null;

  protected groupedView: IndicatorGroup[] = [];
  private suppressGroupedRebuild = false;
  /** Separator for composite collapse keys — not ':' or '|', which appear in IPv6 addresses and URLs. */
  private static readonly CAT_SEP = "\u0001";

  protected tab: string = "copy-paste";
  private targetFile?: File;
  private formData = new FormData();
  protected filePassword = "";
  protected passwordRequired = false;

  protected selectedFiles: File[] = [];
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

  private tempBundle = new Bundle([]);
  protected disableParse = true;

  protected responseTab = "textResponse";

  private readonly objects2DArray = [
    ["artifact", "Artifact"],
    ["directory", "Directory"],
    ["domain-name", "Domain Name"],
    ["email-addr", "Email Address"],
    ["file", "File"],
    ["ipv4-addr", "IPv4 Address"],
    ["ipv6-addr", "IPv6 Address"],
    ["autonomous-system", "Autonomous System"],
    ["mac-addr", "Mac Address"],
    ["process", "Process"],
    ["url", "URL"],
    ["windows-registry-key", "Windows Registry Key"],
    ["x509-certificate", "X509 Certificate"],
    ["malware-analysis", "Malware Analysis"],
    ["malware", "Malware"],
    ["indicator", "Indicator"],
    ["note", "Note"],
  ];

  private vtResultsByHash: Map<string, VtHashResult> = new Map();

  private expandedHashes: Set<string> = new Set();
  protected sigmaFullRules: Map<string, string> = new Map();

  private vtResultsByIp: Map<string, VtIpResult> = new Map();

  private expandedIps: Set<string> = new Set();

  private ipResultTabs: Map<string, string> = new Map();

  private convertedDomains: Map<string, Set<string>> = new Map();
  private convertedDomainResolutionIps: Map<string, Set<string>> = new Map();
  private convertedDomainCommunicatingFileHashes: Map<string, Set<string>> = new Map();
  private convertedUrlServingIps: Map<string, Set<string>> = new Map();
  private createdIpIndicators: Set<string> = new Set();
  private combinedIpPdnsIndicatorIds: Map<string, string> = new Map();
  private ipStixObjectIds: Map<string, string[]> = new Map();
  private ipExcludedObjectsStore: Map<string, StixObject[]> = new Map();
  private ipIncluded: Map<string, boolean> = new Map();

  private hashStixObjectIds: Map<string, string[]> = new Map();
  private hashExcludedObjectsStore: Map<string, StixObject[]> = new Map();
  private hashIncluded: Map<string, boolean> = new Map();

  private vtResultsByDomain: Map<string, VtDomainResult> = new Map();

  private expandedDomains: Set<string> = new Set();
  private domainResultTabs: Map<string, string> = new Map();
  private domainStixObjectIds: Map<string, string[]> = new Map();
  private domainExcludedObjectsStore: Map<string, StixObject[]> = new Map();
  private domainIncluded: Map<string, boolean> = new Map();

  private vtResultsByUrl: Map<string, VtUrlResult> = new Map();

  private expandedUrls: Set<string> = new Set();
  private urlResultTabs: Map<string, string> = new Map();
  private urlStixObjectIds: Map<string, string[]> = new Map();
  private urlExcludedObjectsStore: Map<string, StixObject[]> = new Map();
  private urlIncluded: Map<string, boolean> = new Map();

  protected placeholderTextarea: string = "";

  protected searchedHashCount = 0;
  protected searchedIpCount = 0;
  protected searchedIpv4Count = 0;
  protected searchedIpv6Count = 0;
  protected searchedDomainCount = 0;
  protected searchedUrlCount = 0;

  protected get totalSearchedCount(): number {
    return (
      this.searchedHashCount +
      this.searchedIpCount +
      this.searchedDomainCount +
      this.searchedUrlCount
    );
  }

  constructor(
    @Optional() private readonly dialogRef: MatDialogRef<VtDialogComponent>,
    @Optional() @Inject(MAT_DIALOG_DATA) private readonly data: VtDataInput,
    private readonly vtSearchService: VtSearchService,
    private readonly stixService: StixService,
    private readonly announcementService: AnnouncementService,
    private readonly identifyStix: IdentifyStixService,
    private readonly envService: EnvService,
    private readonly stixFactory: VtStixFactoryService,
  ) {}

  protected get maxTextMb(): number {
    return Math.floor(this.identifyStix.maxTextBytes / (1024 * 1024));
  }

  protected get maxBinaryMb(): number {
    return Math.floor(this.identifyStix.maxBinaryBytes / (1024 * 1024));
  }

  public ngOnInit(): void {
    this.disableParse = false;

    this.placeholderTextarea =
      "Enter file hashes, IP addresses, domains, or URLs (one per line), or paste any text to auto-extract indicators";

    if (this.mode === "embedded" && this.preloadIndicator) {
      if (this.cachedData) {
        this.restoreFromCache(this.cachedData);
      } else {
        this.textBody = this.preloadIndicator;
        setTimeout(() => this.onParse(), 0);
      }
    }
  }

  private restoreFromCache(data: VtDialogCache): void {
    this.parsedObjects = data.parsedObjects || {};
    this.allObjects = data.allObjects || [];
    this.selectedObjects = data.selectedObjects || [];
    this.tempBundle = data.tempBundle || new Bundle([]);
    this.isParsed = data.isParsed || false;
    this.isConfirm = data.isConfirm || false;
    this.textBody = data.textBody || "";
    this.vtResultsByHash = data.vtResultsByHash || new Map();
    this.vtResultsByIp = data.vtResultsByIp || new Map();
    this.expandedHashes = data.expandedHashes || new Set();
    this.expandedIps = data.expandedIps || new Set();
    this.ipResultTabs = data.ipResultTabs || new Map();
    this.hashStixObjectIds = data.hashStixObjectIds || new Map();
    this.ipStixObjectIds = data.ipStixObjectIds || new Map();
    this.hashIncluded = data.hashIncluded || new Map();
    this.ipIncluded = data.ipIncluded || new Map();
    this.hashExcludedObjectsStore = data.hashExcludedObjectsStore || new Map();
    this.ipExcludedObjectsStore = data.ipExcludedObjectsStore || new Map();
    this.vtResultsByDomain = data.vtResultsByDomain || new Map();
    this.expandedDomains = data.expandedDomains || new Set();
    this.domainResultTabs = data.domainResultTabs || new Map();
    this.domainStixObjectIds = data.domainStixObjectIds || new Map();
    this.domainIncluded = data.domainIncluded || new Map();
    this.domainExcludedObjectsStore = data.domainExcludedObjectsStore || new Map();
    this.vtResultsByUrl = data.vtResultsByUrl || new Map();
    this.expandedUrls = data.expandedUrls || new Set();
    this.urlResultTabs = data.urlResultTabs || new Map();
    this.urlStixObjectIds = data.urlStixObjectIds || new Map();
    this.urlIncluded = data.urlIncluded || new Map();
    this.urlExcludedObjectsStore = data.urlExcludedObjectsStore || new Map();
    this.selectAll = data.selectAll || false;
    this.isLoading = false;
    this.rebuildGroupedView();
  }

  private emitCacheData(): void {
    if (this.mode === "embedded") {
      this.vtDataLoaded.emit({
        parsedObjects: this.parsedObjects,
        allObjects: this.allObjects,
        selectedObjects: this.selectedObjects,
        tempBundle: this.tempBundle,
        isParsed: this.isParsed,
        isConfirm: this.isConfirm,
        textBody: this.textBody,
        vtResultsByHash: this.vtResultsByHash,
        vtResultsByIp: this.vtResultsByIp,
        expandedHashes: this.expandedHashes,
        expandedIps: this.expandedIps,
        ipResultTabs: this.ipResultTabs,
        hashStixObjectIds: this.hashStixObjectIds,
        ipStixObjectIds: this.ipStixObjectIds,
        hashIncluded: this.hashIncluded,
        ipIncluded: this.ipIncluded,
        hashExcludedObjectsStore: this.hashExcludedObjectsStore,
        ipExcludedObjectsStore: this.ipExcludedObjectsStore,
        vtResultsByDomain: this.vtResultsByDomain,
        expandedDomains: this.expandedDomains,
        domainResultTabs: this.domainResultTabs,
        domainStixObjectIds: this.domainStixObjectIds,
        domainIncluded: this.domainIncluded,
        domainExcludedObjectsStore: this.domainExcludedObjectsStore,
        vtResultsByUrl: this.vtResultsByUrl,
        expandedUrls: this.expandedUrls,
        urlResultTabs: this.urlResultTabs,
        urlStixObjectIds: this.urlStixObjectIds,
        urlIncluded: this.urlIncluded,
        urlExcludedObjectsStore: this.urlExcludedObjectsStore,
        selectAll: this.selectAll,
      });
    }
  }

  protected onX(): void {
    if (this.dialogRef) this.dialogRef.close();
  }

  protected onBack(): void {
    if (this.isParsed && this.isConfirm) this.isConfirm = false;
    else if (this.isParsed) {
      this.isParsed = false;
      this.searchedHashCount = 0;
      this.searchedIpCount = 0;
      this.searchedIpv4Count = 0;
      this.searchedIpv6Count = 0;
      this.searchedDomainCount = 0;
      this.searchedUrlCount = 0;
    }
  }

  protected textBodyChange(): void {
    if (this.textBody === "") {
      this.disableParse = true;
    } else {
      this.disableParse = false;
    }
  }

  protected onFileChanged(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    this.filePassword = "";
    this.passwordRequired = false;
    this.selectedFiles = Array.from(event.target.files ?? []);
    this.targetFile = this.selectedFiles[0];

    this.formData = new FormData();
    if (this.targetFile) this.formData.append("file", this.targetFile, this.targetFile.name);

    this.extractionMessage = "";
    this.extractionError = "";

    const sizeError = this.targetFile
      ? this.identifyStix.validateUploadSize(this.targetFile)
      : null;
    if (sizeError) {
      this.extractionError = sizeError;
      event.target.value = "";
      this.selectedFiles = [];
      this.targetFile = undefined;
      this.formData = new FormData();
    }
  }

  protected async onExtractFromFile(): Promise<void> {
    if (!this.selectedFiles || this.selectedFiles.length === 0) {
      this.extractionError = "Please select a file first.";
      return;
    }

    this.isExtracting = true;
    this.extractionMessage = "";
    this.extractionError = "";

    try {
      const current = this.selectedFiles[0];
      const nameSplit = current.name.split(".");
      const postfix = nameSplit[nameSplit.length - 1].toLowerCase();

      const sizeError = this.identifyStix.validateUploadSize(current);
      if (sizeError) {
        this.extractionError = sizeError;
        this.isExtracting = false;
        return;
      }

      let result: any = undefined;

      switch (postfix) {
        case "json":
        case "txt":
        case "log":
        case "csv":
        case "html":
        case "xml":
          this.extractProgress = 0;
          result = await this.identifyStix.postIdentifyStixChunked(
            current,
            (p) => (this.extractProgress = p),
          );
          break;
        case "pdf":
        case "docx":
        case "doc":
        case "xls":
        case "xlsx":
        case "rtf":
          result = await this.identifyStix.postIdentifyStixFile(
            this.formData,
            this.targetFile?.name ?? this.selectedFiles[0].name,
            this.filePassword || undefined,
          );
          break;
        default:
          this.extractionError = `Unsupported file type: .${postfix}`;
          this.isExtracting = false;
          return;
      }

      if (!result || !Array.isArray(result.objects)) {
        throw result ?? new Error("The import service returned no data.");
      }
      if (result.objects.length === 0) {
        this.extractionError = "No indicators found in the uploaded file.";
        this.isExtracting = false;
        return;
      }

      const unique = this.collectExtractedIndicators(result.objects);

      if (unique.length === 0) {
        this.extractionError =
          "No VT-relevant indicators (IPs, domains, hashes, URLs) found in the file.";
        this.isExtracting = false;
        return;
      }

      // VT search only accepts linesMax indicators, so don't fill the input with more than that
      const kept = unique.slice(0, this.linesMax);
      const extracted = kept.join("\n");
      if (this.textBody && this.textBody.toString().trim().length > 0) {
        this.textBody = this.textBody.toString().trimEnd() + "\n" + extracted;
      } else {
        this.textBody = extracted;
      }

      this.disableParse = false;
      this.extractionMessage = `Extracted ${kept.length} indicator${kept.length !== 1 ? "s" : ""} from ${current.name}`;
      if (unique.length > this.linesMax) {
        this.extractionMessage += ` (first ${this.linesMax} of ${unique.length.toLocaleString()}${result.truncated ? "+" : ""} found; VT search accepts up to ${this.linesMax})`;
      } else if (result.truncated) {
        this.extractionMessage += ` (stopped at ${IdentifyStixService.MAX_OBJECTS.toLocaleString()} after reading ${result.percentRead}% of the file)`;
      }
      this.selectedFiles = [];
    } catch (e) {
      this.extractionError = toApiError(e).message;
      if (IdentifyStixService.isPasswordError(this.extractionError)) this.passwordRequired = true;
    } finally {
      this.filePassword = "";
      this.isExtracting = false;
      this.extractProgress = null;
    }
  }

  protected async onParse(): Promise<void> {
    await this.envService.checkAuth("/bundle");

    this.selectAll = false;
    this.parsedObjects = {};
    this.allObjects = [];
    this.isLoading = true;

    this.vtResultsByHash.clear();
    this.expandedHashes.clear();
    this.vtResultsByIp.clear();
    this.expandedIps.clear();
    this.ipResultTabs.clear();
    this.convertedDomains.clear();
    this.createdIpIndicators.clear();
    this.combinedIpPdnsIndicatorIds.clear();
    this.ipStixObjectIds.clear();
    this.ipIncluded.clear();
    this.ipExcludedObjectsStore.clear();
    this.hashStixObjectIds.clear();
    this.hashIncluded.clear();
    this.hashExcludedObjectsStore.clear();
    this.vtResultsByDomain.clear();
    this.expandedDomains.clear();
    this.domainResultTabs.clear();
    this.domainStixObjectIds.clear();
    this.convertedDomainResolutionIps.clear();
    this.convertedDomainCommunicatingFileHashes.clear();
    this.domainIncluded.clear();
    this.domainExcludedObjectsStore.clear();
    this.vtResultsByUrl.clear();
    this.expandedUrls.clear();
    this.urlResultTabs.clear();
    this.urlStixObjectIds.clear();
    this.urlIncluded.clear();
    this.urlExcludedObjectsStore.clear();
    this.convertedUrlServingIps.clear();
    this.groupedView = [];

    let classification = validateAndClassifyInputs(this.textBody.toString());

    // Auto-detect free-form text: if there are invalid entries, try to extract IPs/hashes
    if (classification.invalid.length > 0) {
      const extracted = await this.extractIndicatorsFromText(this.textBody.toString());
      if (extracted) {
        this.textBody = extracted;
        classification = validateAndClassifyInputs(extracted);
      }
      // If extraction found nothing or still has issues, fall through to existing error handling
    }

    if (classification.cidr.length > 0) {
      const cidrList = classification.cidr.join(", ");
      this.announcementService.show(
        "Invalid Input",
        `CIDR ranges are not supported, please enter individual IP addresses: ${cidrList}`,
        "warning",
        false,
      );
      this.isLoading = false;
      return;
    }

    if (classification.invalid.length > 0) {
      const invalidList = classification.invalid.join(", ");
      this.announcementService.show(
        "Invalid Input",
        `The following entries are not valid IP addresses, hashes, domains, or URLs: ${invalidList}`,
        "warning",
        false,
      );
      if (
        classification.ips.length === 0 &&
        classification.hashes.length === 0 &&
        classification.domains.length === 0 &&
        classification.urls.length === 0
      ) {
        this.isLoading = false;
        return;
      }
    }

    this.searchedHashCount = classification.hashes.length;
    this.searchedIpCount = classification.ips.length;
    this.searchedIpv4Count = classification.ipv4.length;
    this.searchedIpv6Count = classification.ipv6.length;
    this.searchedDomainCount = classification.domains.length;
    this.searchedUrlCount = classification.urls.length;
    const totalIndicators =
      classification.ips.length +
      classification.hashes.length +
      classification.domains.length +
      classification.urls.length;
    if (totalIndicators > this.linesMax) {
      this.announcementService.show(
        "Too Many Indicators",
        `Found ${totalIndicators} indicators but the maximum is ${this.linesMax}. Please reduce the number of indicators.`,
        "warning",
        false,
      );
      this.isLoading = false;
      return;
    }

    try {
      // --- IP Processing ---
      if (classification.ips.length > 0) {
        await this.handleSearch("ip", classification.ips);
      }

      // --- Domain Processing ---
      if (classification.domains.length > 0) {
        await this.handleSearch("domain", classification.domains);
      }

      // --- URL Processing ---
      if (classification.urls.length > 0) {
        await this.handleSearch("url", classification.urls);
      }

      // --- Hash Processing ---
      if (classification.hashes.length > 0) {
        const hashOnlyText = classification.hashes.join("\n");
        let result: any = await this.identifyStix.postIdentifyStixVirusTotal(hashOnlyText);
        if (result == undefined || !result.objects || result.objects.length === 0) {
          this.announcementService.show("Parse Error", "Not supported data type", "error", false);
        } else {
          // Add initial parsed objects
          for (let obj of result.objects) {
            this.allObjects.push(obj);

            if (this.parsedObjects[obj["type"]]) {
              this.parsedObjects[obj["type"]].push(obj);
            } else {
              this.parsedObjects[obj["type"]] = [obj];
            }
          }

          const promises: Promise<VtHashSearchResult>[] = [];
          const processedHashes = new Set<string>();

          // Only fan out over the files parsed from the typed hashes — allObjects also holds the
          // file objects the domain/URL relation conversions created, and searching those would
          // both spam VT and rewrite their ids out from under their relationships.
          result.objects.forEach((obj: any) => {
            switch (obj.type) {
              case "file":
                if (obj.hashes && Object.keys(obj.hashes).length > 0) {
                  // Prefer SHA-256 for searching and deduplication
                  const sha256 = obj.hashes["SHA-256"] || obj.hashes["sha256"];
                  const sha1 = obj.hashes["SHA-1"] || obj.hashes["sha1"];
                  const md5 = obj.hashes["MD5"] || obj.hashes["md5"];

                  const hashToSearch = sha256 || sha1 || md5 || Object.values(obj.hashes)[0];
                  const dedupKey = sha256 || hashToSearch;

                  // Only search if we haven't already searched this file
                  if (!processedHashes.has(dedupKey)) {
                    processedHashes.add(dedupKey);
                    promises.push(this.searchVtHash(hashToSearch, obj));
                  }
                }
                break;
            }
          });

          const results = await Promise.all(promises);

          // Process results and store VT data per hash
          results.forEach((result) => {
            if (result && result.success) {
              // Store VT results for this hash for display
              if (result.vtData) {
                this.vtResultsByHash.set(result.vtData.hash, {
                  hash: result.vtData.hash,
                  hashResult: result.vtData.hashResult,
                  ttpResult: result.vtData.ttpResult,
                  hasData: result.vtData.hasData,
                });
              }

              // Track all STIX object IDs belonging to this hash
              const hashKey = result.vtData?.hash;
              if (hashKey) {
                const ids: string[] = [...(result.fileIds || [])];
                result.newFiles.forEach((f: { id: string }) => ids.push(f.id));
                result.newIndicators.forEach((ind: { id: string }) => ids.push(ind.id));
                result.newMalwareAnalyses.forEach((ma: { id: string }) => ids.push(ma.id));
                result.newMalware.forEach((m: { id: string }) => ids.push(m.id));
                this.hashStixObjectIds.set(hashKey, ids);
              }

              // Add new file objects to STIX bundle
              result.newFiles.forEach((fileObj) => {
                this.allObjects.push(fileObj);
                if (this.parsedObjects["file"]) {
                  this.parsedObjects["file"].push(fileObj);
                } else {
                  this.parsedObjects["file"] = [fileObj];
                }
              });

              // Add new indicators
              result.newIndicators.forEach((indicator) => {
                this.allObjects.push(indicator);
                if (this.parsedObjects["indicator"]) {
                  this.parsedObjects["indicator"].push(indicator);
                } else {
                  this.parsedObjects["indicator"] = [indicator];
                }
              });

              // Add new malware analysis objects
              result.newMalwareAnalyses.forEach((ma) => {
                this.allObjects.push(ma);
                if (this.parsedObjects["malware-analysis"]) {
                  this.parsedObjects["malware-analysis"].push(ma);
                } else {
                  this.parsedObjects["malware-analysis"] = [ma];
                }
              });

              // Add new malware objects
              result.newMalware.forEach((malware) => {
                this.allObjects.push(malware);
                if (this.parsedObjects["malware"]) {
                  this.parsedObjects["malware"].push(malware);
                } else {
                  this.parsedObjects["malware"] = [malware];
                }
              });
            }
          });

          // Fetch full Sigma rule YAMLs for all hashes in parallel
          const sigmaFetchPromises = results
            .filter((r) => r && r.success && r.vtData?.hash)
            .map((r) => this.fetchAllSigmaRules(r.vtData.hash));
          await Promise.allSettled(sigmaFetchPromises);

          // Create STIX Indicator SDOs for IDS and Sigma rules
          for (const result of results) {
            if (result && result.success && result.vtData?.hash) {
              const ruleIndicators = this.stixFactory.createRuleIndicators(
                this.vtResultsByHash.get(result.vtData.hash),
                this.sigmaFullRules,
              );
              ruleIndicators.forEach((ind) => {
                this.addStixObject(ind);
                this.trackHashStixObject(result.vtData.hash, ind.id);
              });
            }
          }

          // Aggregate all errors
          const allErrors = results
            .filter((r) => r && r.errors && r.errors.length > 0)
            .flatMap((r) => r.errors);

          if (allErrors.length > 0) {
            this.announcementService.show(
              "VirusTotal Data Not Found",
              allErrors.join("\n\n"),
              "error",
              false,
            );
          }
        }
      }
    } catch (error) {
      console.error("Error processing VT results:", error);
      this.announcementService.show(
        "Processing Error",
        "An error occurred while processing VirusTotal results",
        "error",
        false,
      );
    } finally {
      if (this.parsedObjects) this.isParsed = true;
      this.selectAll = false;
      this.updateSelectAll();
      this.isLoading = false;
      this.emitCacheData();
    }
  }

  /** What differs per indicator kind in handleSearch. */
  private readonly searchConfig: Record<
    RelationKind,
    {
      label: string;
      search: (value: string) => Promise<VtRelationSearchResult>;
      loadRelations: (value: string) => Promise<void>;
      addObjects: (result: VtRelationSearchResult) => void;
    }
  > = {
    ip: {
      label: "IP",
      search: (ip) => this.searchVtIp(ip),
      loadRelations: (ip) => this.loadAllRelations("ip", ip),
      addObjects: (result) => this.addIpSearchObjects(result as VtIpSearchResult),
    },
    domain: {
      label: "domain",
      search: (domain) => this.searchVtDomain(domain),
      loadRelations: (domain) => this.loadAllRelations("domain", domain),
      addObjects: (result) => this.addDomainSearchObjects(result as VtDomainSearchResult),
    },
    url: {
      label: "URL",
      search: (url) => this.searchVtUrl(url),
      loadRelations: (url) => this.loadAllUrlRelations(url),
      addObjects: (result) => this.addUrlSearchObjects(result as VtUrlSearchResult),
    },
  };

  private async handleSearch(kind: RelationKind, values: string[]): Promise<void> {
    const config = this.searchConfig[kind];
    const promises = values.map((value) => config.search(value));

    try {
      const results = await Promise.all(promises);

      const relationPromises: Promise<void>[] = [];

      results.forEach((result, i) => {
        if (result && result.success) {
          if (result.vtData) {
            const value = values[i];
            this.resultsWithRelations(kind).set(value, { ...result.vtData });

            if (result.vtData.hasData) {
              relationPromises.push(config.loadRelations(value));
            }
          }

          config.addObjects(result);
        }
      });

      await Promise.all(relationPromises);

      const allErrors = results
        .filter((r) => r && r.errors && r.errors.length > 0)
        .flatMap((r) => r.errors);

      if (allErrors.length > 0) {
        this.announcementService.show(
          "VirusTotal Data Not Found",
          allErrors.join("\n\n"),
          "error",
          false,
        );
      }
    } catch (error) {
      console.error(`Error processing VT ${config.label} results:`, error);
      this.announcementService.show(
        "Processing Error",
        `An error occurred while processing VirusTotal ${config.label} results`,
        "error",
        false,
      );
    }
  }

  private addIpSearchObjects(result: VtIpSearchResult): void {
    if (result.ipObj) {
      this.allObjects.push(result.ipObj);
      if (this.parsedObjects[result.ipObj.type]) {
        this.parsedObjects[result.ipObj.type].push(result.ipObj);
      } else {
        this.parsedObjects[result.ipObj.type] = [result.ipObj];
      }
      this.trackIpStixObject(result.vtData.ip, result.ipObj.id);

      // Create a simple IP indicator upfront; replaced by combined pDNS indicator when domains load
      const simpleIpIndicator = this.stixFactory.createIpIndicatorObject(result.vtData.ip);
      this.allObjects.push(simpleIpIndicator);
      if (!this.parsedObjects["indicator"]) this.parsedObjects["indicator"] = [];
      this.parsedObjects["indicator"].push(simpleIpIndicator);
      this.trackIpStixObject(result.vtData.ip, simpleIpIndicator.id);
    }

    if (result.whoisNoteObj && !this.hasWhoisNoteFor(result.whoisNoteObj.object_refs![0])) {
      this.addStixObject(result.whoisNoteObj);
      this.trackIpStixObject(result.vtData.ip, result.whoisNoteObj.id);
    }
  }

  private addDomainSearchObjects(result: VtDomainSearchResult): void {
    if (result.domainObj) {
      this.addStixObject(result.domainObj);
      this.trackDomainStixObject(result.vtData.domain, result.domainObj.id);

      const domainIndicator = this.stixFactory.createDomainSearchIndicatorObject(
        result.vtData.domain,
      );
      this.addStixObject(domainIndicator);
      this.trackDomainStixObject(result.vtData.domain, domainIndicator.id);
    }

    if (result.x509CertObj) {
      this.addStixObject(result.x509CertObj);
      this.trackDomainStixObject(result.vtData.domain, result.x509CertObj.id);
    }

    if (result.whoisNoteObj && !this.hasWhoisNoteFor(result.whoisNoteObj.object_refs![0])) {
      this.addStixObject(result.whoisNoteObj);
      this.trackDomainStixObject(result.vtData.domain, result.whoisNoteObj.id);
    }
  }

  private addUrlSearchObjects(result: VtUrlSearchResult): void {
    if (result.urlObj) {
      this.addStixObject(result.urlObj);
      this.trackUrlStixObject(result.vtData.url, result.urlObj.id);

      const urlIndicator = this.stixFactory.createUrlSearchIndicatorObject(result.vtData.url);
      this.addStixObject(urlIndicator);
      this.trackUrlStixObject(result.vtData.url, urlIndicator.id);

      // Distinct final URL (redirect target) as its own SCO, linked to the submitted URL.
      if (result.finalUrlObj) {
        this.addStixObject(result.finalUrlObj);
        this.trackUrlStixObject(result.vtData.url, result.finalUrlObj.id);

        const finalRel = this.stixFactory.createRelationshipObject(
          result.urlObj.id,
          result.finalUrlObj.id,
          "related-to",
        );
        this.addStixObject(finalRel);
        this.trackUrlStixObject(result.vtData.url, finalRel.id);
      }

      // One malware-analysis per malicious/suspicious engine.
      const malwareAnalyses = this.stixFactory.createUrlMalwareAnalysisObjects(
        getUrlDetectionResults(this.vtResultsByUrl.get(result.vtData.url)),
        result.urlObj.id,
      );
      malwareAnalyses.forEach((ma) => {
        this.addStixObject(ma);
        this.trackUrlStixObject(result.vtData.url, ma.id);
      });
    }
  }

  private async searchVtHash(data: string, obj: any): Promise<VtHashSearchResult> {
    try {
      const vtHashResult = await this.vtSearchService.vtHashSearch(data);
      const vtTtpResult = await this.vtSearchService.vtHashTtpSearch(data);

      const errors: string[] = [];

      // Clean filenames from VT results
      if (
        vtHashResult &&
        vtHashResult.data &&
        vtHashResult.data.attributes &&
        vtHashResult.data.attributes.names
      ) {
        vtHashResult.data.attributes.names = cleanFilenames(vtHashResult.data.attributes.names);
      }

      // Store VT data for display (even if processing fails)
      const vtData = {
        hash: data,
        hashResult: vtHashResult,
        ttpResult: vtTtpResult,
        hasData: !!(vtHashResult && vtHashResult.data && vtHashResult.data.attributes),
      };

      if (!vtData.hasData && vtHashResult && vtHashResult.message) {
        console.info(vtHashResult.message);
        errors.push(
          `No hash content were returned from VirusTotal for ${data}. We have generated STIX object to be included in your report.`,
        );
      }

      const built = this.stixFactory.buildHashSearchObjects(obj, vtHashResult, vtTtpResult);
      return { success: true, errors, ...built, vtData };
    } catch (e) {
      console.error(`Error in searchVtHash for ${data}:`, e);
      return {
        success: false,
        errors: [`Error encountered for ${data}: ${e}`],
        fileIds: [],
        newFiles: [],
        newIndicators: [],
        newMalwareAnalyses: [],
        newMalware: [],
        vtData: {
          hash: data,
          hashResult: null,
          ttpResult: null,
          hasData: false,
        },
      };
    }
  }

  protected onConfirm(): void {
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

    this.onAddToBundle();
  }

  protected getStixPreview(): Bundle {
    return this.tempBundle;
  }

  protected onAddToBundle(): void {
    if (this.mode === "embedded") {
      this.stixObjectsSelected.emit(this.tempBundle.objects || []);
    } else if (this.dialogRef) {
      this.dialogRef.close({ selectedObjects: this.tempBundle });
    }
  }

  protected updateSelectAll(): void {
    this.selectedObjects = [];

    if (this.selectAll === false) {
      for (let obj of this.allObjects) {
        this.selectedObjects.push(obj.id);
      }
    }

    if (this.selectAll === true) this.selectAll = false;
    else this.selectAll = true;

    for (const ip of this.ipStixObjectIds.keys()) {
      // Excluded IPs keep their objects in the excluded store; rebuilding would re-add an indicator.
      if (!this.isIncluded("ip", ip)) continue;
      this.rebuildIndicatorForIp(ip);
    }

    this.rebuildGroupedView();
  }

  protected updateSelectedObjects(id: string): void {
    let found = false;

    let i = this.selectedObjects.indexOf(id);
    while (i !== -1) {
      found = true;
      this.selectedObjects.splice(i, 1);
      i = this.selectedObjects.indexOf(id);
    }

    if (!found) this.selectedObjects.push(id);
    if (this.allObjects.length === this.selectedObjects.length) {
      this.selectAll = true;
    } else {
      this.selectAll = false;
    }

    // Sync the paired observed-data object when a domain is toggled
    if (id.startsWith("domain-name--")) {
      const pairedObserved = this.allObjects.find(
        (o) =>
          o.type === "observed-data" && Array.isArray(o.object_refs) && o.object_refs.includes(id),
      );
      if (pairedObserved) {
        const domainIsNowSelected = !found;
        const observedIdx = this.selectedObjects.indexOf(pairedObserved.id);
        if (domainIsNowSelected && observedIdx === -1) {
          this.selectedObjects.push(pairedObserved.id);
        } else if (!domainIsNowSelected && observedIdx !== -1) {
          this.selectedObjects.splice(observedIdx, 1);
        }
      }
    }

    // Rebuild the pDNS indicator to reflect the newly selected/deselected domain
    this.onDomainObjectToggled(id);

    this.rebuildGroupedView();
  }

  protected toggleIndicatorSelection(group: IndicatorGroup): void {
    if (group.excluded) return;

    const target = group.selectState !== "all";

    this.suppressGroupedRebuild = true;
    try {
      // Domains first: each one triggers rebuildIndicatorForIp, which replaces the indicator
      // and relationship objects mid-loop, so their ids must be re-derived afterwards.
      for (const id of this.getGroupObjectIds(group.key)) {
        if (!id.startsWith("domain-name--")) continue;
        if (this.getSelected(id) !== target) this.updateSelectedObjects(id);
      }

      const live = new Set(this.allObjects.map((o) => o.id));
      for (const id of this.getGroupObjectIds(group.key)) {
        if (id.startsWith("domain-name--") || !live.has(id)) continue;
        // The re-check keeps the paired observed-data side effect above from double-flipping.
        if (this.getSelected(id) !== target) this.updateSelectedObjects(id);
      }
    } finally {
      this.suppressGroupedRebuild = false;
    }

    this.rebuildGroupedView();
  }

  /** Called after a STIX Objects tab checkbox toggles. If the toggled object is a domain-name
   *  belonging to an IP cluster, rebuilds the indicator to only include selected domains.
   *  Falls back to a simple IP indicator when no domains remain selected. */
  private onDomainObjectToggled(toggledId: string): void {
    if (!toggledId.startsWith("domain-name--")) return;

    // Find which IP cluster this domain belongs to
    let ownerIp: string | null = null;
    for (const [ip, ids] of this.ipStixObjectIds) {
      if (ids.includes(toggledId)) {
        ownerIp = ip;
        break;
      }
    }
    if (!ownerIp) return;

    this.rebuildIndicatorForIp(ownerIp);
  }

  /** Rebuilds the indicator for an IP cluster based on currently selected domain objects.
   *  Creates a combined pDNS indicator when domains are selected, or reverts to a simple
   *  IP indicator when no domains are selected. */
  private rebuildIndicatorForIp(ownerIp: string): void {
    const allDomainIdsForIp = (this.ipStixObjectIds.get(ownerIp) || []).filter((id) =>
      id.startsWith("domain-name--"),
    );

    const selectedHostnames = allDomainIdsForIp
      .filter((id) => this.selectedObjects.includes(id))
      .map((id) => this.allObjects.find((o) => o.id === id)?.value)
      .filter((v): v is string => !!v);

    // Remove the existing indicator (simple or combined) for this IP
    const existingIndicatorId =
      this.combinedIpPdnsIndicatorIds.get(ownerIp) ||
      this.ipStixObjectIds.get(ownerIp)?.find((id) => id.startsWith("indicator--"));

    let oldIndicatorWasSelected = false;
    if (existingIndicatorId) {
      oldIndicatorWasSelected =
        Array.isArray(this.selectedObjects) && this.selectedObjects.includes(existingIndicatorId);

      // Remove relationships pointing from the old indicator before removing the indicator itself
      this.removeRelationshipsForIndicator(ownerIp, existingIndicatorId);

      this.allObjects = this.allObjects.filter((o) => o.id !== existingIndicatorId);
      if (this.parsedObjects["indicator"]) {
        this.parsedObjects["indicator"] = this.parsedObjects["indicator"].filter(
          (o: any) => o.id !== existingIndicatorId,
        );
        if (this.parsedObjects["indicator"].length === 0) delete this.parsedObjects["indicator"];
      }
      if (oldIndicatorWasSelected && Array.isArray(this.selectedObjects)) {
        const idx = this.selectedObjects.indexOf(existingIndicatorId);
        if (idx !== -1) this.selectedObjects.splice(idx, 1);
      }
      this.ipStixObjectIds.set(
        ownerIp,
        (this.ipStixObjectIds.get(ownerIp) || []).filter((id) => id !== existingIndicatorId),
      );
      this.combinedIpPdnsIndicatorIds.delete(ownerIp);
    }

    // Build the replacement indicator
    let newIndicator: StixObject;
    if (selectedHostnames.length > 0) {
      newIndicator = this.stixFactory.createCombinedIpDomainIndicatorObject(
        ownerIp,
        selectedHostnames,
      );
      this.combinedIpPdnsIndicatorIds.set(ownerIp, newIndicator.id);
    } else {
      // No domains selected — revert to simple IP indicator
      newIndicator = this.stixFactory.createIpIndicatorObject(ownerIp);
    }

    this.allObjects.push(newIndicator);
    if (!this.parsedObjects["indicator"]) this.parsedObjects["indicator"] = [];
    this.parsedObjects["indicator"].push(newIndicator);
    this.trackIpStixObject(ownerIp, newIndicator.id);

    // Carry the old indicator's selection state onto the new one
    if (oldIndicatorWasSelected && Array.isArray(this.selectedObjects)) {
      if (!this.selectedObjects.includes(newIndicator.id)) {
        this.selectedObjects.push(newIndicator.id);
      }
    }

    // Create based-on relationships for each selected observed-data (combined indicator only)
    if (selectedHostnames.length > 0) {
      const selectedObsIds = selectedHostnames
        .map((hostname) => {
          const domainObj = this.allObjects.find(
            (o) => o.type === "domain-name" && o.value === hostname,
          );
          if (!domainObj) return null;
          return (
            this.allObjects.find(
              (o) =>
                o.type === "observed-data" &&
                Array.isArray(o.object_refs) &&
                o.object_refs.includes(domainObj.id),
            )?.id || null
          );
        })
        .filter((id): id is string => !!id);

      for (const obsId of selectedObsIds) {
        const rel = this.stixFactory.createRelationshipObject(newIndicator.id, obsId);
        this.allObjects.push(rel);
        if (!this.parsedObjects["relationship"]) this.parsedObjects["relationship"] = [];
        this.parsedObjects["relationship"].push(rel);
        this.trackIpStixObject(ownerIp, rel.id);
        if (oldIndicatorWasSelected && !this.selectedObjects.includes(rel.id)) {
          this.selectedObjects.push(rel.id);
        }
      }
    }

    // Re-evaluate selectAll after the indicator swap
    this.selectAll = this.allObjects.length === this.selectedObjects.length;
  }

  private getSelected(id: string): boolean {
    return this.selectedObjects?.includes(id);
  }

  /** Rebuilds the STIX Objects tab view model from allObjects plus the live indicator tracking maps.
   *  Must be called after anything that mutates allObjects, parsedObjects or selectedObjects —
   *  rebuildIndicatorForIp in particular destroys and recreates object ids. */
  private rebuildGroupedView(): void {
    if (this.suppressGroupedRebuild) return;

    const objById = new Map<string, StixObject>(this.allObjects.map((o) => [o.id, o]));
    const selected = new Set<string>(
      Array.isArray(this.selectedObjects) ? this.selectedObjects : [],
    );
    const claimed = new Set<string>();
    const groups: IndicatorGroup[] = [];

    const sources: {
      type: IndicatorType;
      values: string[];
      ids: Map<string, string[]>;
      included: (v: string) => boolean;
    }[] = [
      {
        type: "hash",
        values: this.getHashesWithResults(),
        ids: this.hashStixObjectIds,
        included: (v) => this.isIncluded("hash", v),
      },
      {
        type: "ip",
        values: this.getIpsWithResults(),
        ids: this.ipStixObjectIds,
        included: (v) => this.isIncluded("ip", v),
      },
      {
        type: "domain",
        values: this.getDomainsWithResults(),
        ids: this.domainStixObjectIds,
        included: (v) => this.isIncluded("domain", v),
      },
      {
        type: "url",
        values: this.getUrlsWithResults(),
        ids: this.urlStixObjectIds,
        included: (v) => this.isIncluded("url", v),
      },
    ];

    for (const source of sources) {
      for (const value of source.values) {
        const objects: StixObject[] = [];
        for (const id of source.ids.get(value) || []) {
          const obj = objById.get(id);
          if (!obj) continue;
          claimed.add(id);
          objects.push(obj);
        }
        groups.push(
          this.buildIndicatorGroup(
            `${source.type}:${value}`,
            source.type,
            value,
            objects,
            selected,
            !source.included(value),
          ),
        );
      }
    }

    // Anything not tracked to a searched indicator still needs a home, so it stays selectable.
    const orphans = this.allObjects.filter((o) => !claimed.has(o.id));
    if (orphans.length > 0) {
      groups.push(this.buildIndicatorGroup("other", "other", "", orphans, selected, false));
    }

    this.groupedView = groups.filter((g) => g.excluded || g.visibleCount > 0);
  }

  private buildIndicatorGroup(
    key: string,
    type: IndicatorType,
    value: string,
    objects: StixObject[],
    selected: Set<string>,
    excluded: boolean,
  ): IndicatorGroup {
    const byType = new Map<string, StixObject[]>();
    for (const obj of objects) {
      const bucket = byType.get(obj.type);
      if (bucket) bucket.push(obj);
      else byType.set(obj.type, [obj]);
    }

    const types: StixTypeGroup[] = [];
    let visibleCount = 0;
    let visibleSelectedCount = 0;

    // objects2DArray is a whitelist as well as an ordering: types absent from it (observed-data,
    // relationship) stay hidden and out of the counts, but are still toggled by the group checkbox.
    for (const [stixType, label] of this.objects2DArray) {
      const bucket = byType.get(stixType);
      if (!bucket || bucket.length === 0) continue;

      const collapseKey = `${key}${VtDialogComponent.CAT_SEP}${stixType}`;

      types.push({ type: stixType, label, collapseKey, objects: bucket });
      visibleCount += bucket.length;
      visibleSelectedCount += bucket.filter((o) => selected.has(o.id)).length;
    }

    let selectState: GroupSelectState = "none";
    if (visibleCount > 0 && visibleSelectedCount === visibleCount) selectState = "all";
    else if (visibleSelectedCount > 0) selectState = "some";

    return {
      key,
      type,
      value,
      label: type === "other" ? "Other Objects" : value,
      typeBadge: indicatorTypeBadge(type, value),
      typeBadgeClass: indicatorTypeBadgeClass(type),
      excluded,
      visibleCount,
      visibleSelectedCount,
      selectState,
      types,
    };
  }

  /** Re-derives every object id belonging to a group from the live maps, including the types the
   *  tab hides. Always call this instead of reading a group snapshot — ids change as selections
   *  trigger rebuildIndicatorForIp. */
  private getGroupObjectIds(key: string): string[] {
    if (key === "other") {
      const claimed = new Set<string>();
      for (const map of [
        this.hashStixObjectIds,
        this.ipStixObjectIds,
        this.domainStixObjectIds,
        this.urlStixObjectIds,
      ]) {
        for (const ids of map.values()) ids.forEach((id) => claimed.add(id));
      }
      return this.allObjects.filter((o) => !claimed.has(o.id)).map((o) => o.id);
    }

    const sep = key.indexOf(":");
    const type = key.slice(0, sep);
    const value = key.slice(sep + 1);

    switch (type) {
      case "hash":
        return [...(this.hashStixObjectIds.get(value) || [])];
      case "ip":
        return [...(this.ipStixObjectIds.get(value) || [])];
      case "domain":
        return [...(this.domainStixObjectIds.get(value) || [])];
      case "url":
        return [...(this.urlStixObjectIds.get(value) || [])];
      default:
        return [];
    }
  }

  protected toggleHashExpansion(hash: string): void {
    if (this.expandedHashes.has(hash)) {
      this.expandedHashes.delete(hash);
    } else {
      this.expandedHashes.add(hash);
    }
  }

  protected isHashExpanded(hash: string): boolean {
    return this.expandedHashes.has(hash);
  }

  protected getHashesWithResults(): string[] {
    return Array.from(this.vtResultsByHash.keys());
  }

  protected getVtResultForHash(hash: string): VtHashResult {
    return this.vtResultsByHash.get(hash)!;
  }

  private async fetchAllSigmaRules(hash: string): Promise<void> {
    const rules = getSigmaRules(this.vtResultsByHash.get(hash));
    const uniqueIds = [...new Set(rules.map((r) => r.rule_id).filter(Boolean))];
    const toFetch = uniqueIds.filter((id) => !this.sigmaFullRules.has(id));
    if (toFetch.length === 0) return;

    const results = await Promise.allSettled(
      toFetch.map((id) => this.vtSearchService.vtSigmaRule(id).then((resp) => ({ id, resp }))),
    );
    for (const result of results) {
      if (result.status === "fulfilled") {
        const yamlRule = result.value.resp?.data?.attributes?.rule;
        if (yamlRule) {
          this.sigmaFullRules.set(result.value.id, yamlRule);
        }
      }
    }
  }

  private async extractIndicatorsFromText(text: string): Promise<string | null> {
    try {
      const result: any = await this.identifyStix.postIdentifyStix(text);
      const serverObjects = result?.objects ?? [];

      const indicators = this.collectExtractedIndicators(serverObjects);
      return indicators.length > 0 ? indicators.join("\n") : null;
    } catch (e) {
      console.error("Error extracting indicators from text:", e);
      return null;
    }
  }

  /** Collect canonical server values, suppressing domains already represented by a URL. */
  private collectExtractedIndicators(objects: StixObject[]): string[] {
    const ips: string[] = [];
    const domains: string[] = [];
    const hashes: string[] = [];
    const urls: string[] = [];

    for (const obj of objects) {
      switch (obj.type) {
        case "ipv4-addr":
        case "ipv6-addr":
          if (obj.value) ips.push(obj.value);
          break;
        case "domain-name":
          if (obj.value) domains.push(obj.value);
          break;
        case "url":
          if (obj.value) urls.push(obj.value);
          break;
        case "file":
          if (obj.hashes) {
            const hash =
              obj.hashes["SHA-256"] ||
              obj.hashes["SHA-1"] ||
              obj.hashes["MD5"] ||
              obj.hashes["SHA-512"] ||
              obj.hashes["SSDEEP"] ||
              obj.hashes["TLSH"];
            if (hash) hashes.push(hash);
          }
          break;
      }
    }

    const urlHosts = new Set<string>();
    for (const u of urls) {
      try {
        urlHosts.add(new URL(u).hostname.toLowerCase());
      } catch {
        // ignore invalid URLs
      }
    }

    const filteredDomains = domains.filter((domain) => !urlHosts.has(domain.toLowerCase()));

    return [...new Set([...urls, ...ips, ...filteredDomains, ...hashes])];
  }

  private async searchVtIp(ip: string): Promise<VtIpSearchResult> {
    try {
      const vtIpResult = await this.vtSearchService.vtIpSearch(ip);

      const errors: string[] = [];
      let ipObj: StixObject | null = null;
      let whoisNoteObj: StixObject | null = null;

      const vtData = {
        ip: ip,
        ipResult: vtIpResult,
        hasData: !!(vtIpResult && vtIpResult.data && vtIpResult.data.attributes),
      };

      if (vtIpResult && vtIpResult.data) {
        const ipType = detectIpType(ip);
        ipObj = this.stixFactory.createIpObject(ip, ipType);

        const rawWhois = vtIpResult.data.attributes?.whois;
        if (rawWhois?.trim()) {
          whoisNoteObj = this.stixFactory.createWhoisNoteObject(
            ip,
            ipObj.id,
            rawWhois,
            vtIpResult.data.attributes?.whois_date,
          );
        }
      } else if (vtIpResult && vtIpResult.message) {
        console.info(vtIpResult.message);
        errors.push(
          `No IP data returned from VirusTotal for ${ip}. We have generated a STIX object to be included in your report.`,
        );

        const ipType = detectIpType(ip);
        ipObj = this.stixFactory.createIpObject(ip, ipType);
      }

      return {
        success: true,
        errors,
        ipObj,
        whoisNoteObj,
        vtData,
      };
    } catch (e) {
      console.error(`Error in searchVtIp for ${ip}:`, e);

      const ipType = detectIpType(ip);
      const ipObj = this.stixFactory.createIpObject(ip, ipType);

      return {
        success: false,
        errors: [`Error encountered for ${ip}: ${e}`],
        ipObj,
        whoisNoteObj: null,
        vtData: {
          ip: ip,
          ipResult: null,
          hasData: false,
        },
      };
    }
  }

  private async searchVtDomain(domain: string): Promise<VtDomainSearchResult> {
    try {
      const vtDomainResult = await this.vtSearchService.vtDomainSearch(domain);

      const errors: string[] = [];
      let domainObj: StixObject | null = null;
      let x509CertObj: StixObject | null = null;
      let whoisNoteObj: StixObject | null = null;

      const vtData = {
        domain: domain,
        domainResult: vtDomainResult,
        hasData: !!(vtDomainResult && vtDomainResult.data && vtDomainResult.data.attributes),
      };

      if (vtDomainResult && vtDomainResult.data) {
        domainObj = this.stixFactory.createDomainSearchObject(domain);
        const cert = vtDomainResult.data.attributes?.last_https_certificate;
        if (cert) {
          x509CertObj = this.stixFactory.createX509CertificateObject(cert);
        }

        const rawWhois = vtDomainResult.data.attributes?.whois;
        if (rawWhois?.trim()) {
          whoisNoteObj = this.stixFactory.createWhoisNoteObject(
            domain,
            domainObj.id,
            rawWhois,
            vtDomainResult.data.attributes?.whois_date,
          );
        }
      } else if (vtDomainResult && vtDomainResult.message) {
        console.info(vtDomainResult.message);
        errors.push(
          `No domain data returned from VirusTotal for ${domain}. We have generated a STIX object to be included in your report.`,
        );
        domainObj = this.stixFactory.createDomainSearchObject(domain);
      }

      return { success: true, errors, domainObj, x509CertObj, whoisNoteObj, vtData };
    } catch (e) {
      console.error(`Error in searchVtDomain for ${domain}:`, e);
      const domainObj = this.stixFactory.createDomainSearchObject(domain);

      return {
        success: false,
        errors: [`Error encountered for ${domain}: ${e}`],
        domainObj,
        x509CertObj: null,
        whoisNoteObj: null,
        vtData: { domain: domain, domainResult: null, hasData: false },
      };
    }
  }

  private trackDomainStixObject(domain: string, objectId: string): void {
    const ids = this.domainStixObjectIds.get(domain) || [];
    ids.push(objectId);
    this.domainStixObjectIds.set(domain, ids);
  }

  private async searchVtUrl(url: string): Promise<VtUrlSearchResult> {
    try {
      const vtUrlResult = await this.vtSearchService.vtUrlSearch(url);

      const errors: string[] = [];
      let urlObj: StixObject | null = null;
      let finalUrlObj: StixObject | null = null;

      const vtData = {
        url: url,
        urlResult: vtUrlResult,
        hasData: !!(vtUrlResult && vtUrlResult.data && vtUrlResult.data.attributes),
      };

      if (vtUrlResult && vtUrlResult.data) {
        urlObj = this.stixFactory.createUrlSearchObject(url);
      } else if (vtUrlResult && vtUrlResult.message) {
        console.info(vtUrlResult.message);
        errors.push(
          `No URL data returned from VirusTotal for ${url}. We have generated a STIX object to be included in your report.`,
        );
        urlObj = this.stixFactory.createUrlSearchObject(url);
      }

      const finalUrl = vtUrlResult?.data?.attributes?.last_final_url;
      if (finalUrl && finalUrl !== url) {
        finalUrlObj = this.stixFactory.createUrlSearchObject(finalUrl);
      }

      return { success: true, errors, urlObj, finalUrlObj, vtData };
    } catch (e) {
      console.error(`Error in searchVtUrl for ${url}:`, e);
      const urlObj = this.stixFactory.createUrlSearchObject(url);

      return {
        success: false,
        errors: [`Error encountered for ${url}: ${e}`],
        urlObj,
        finalUrlObj: null,
        vtData: { url: url, urlResult: null, hasData: false },
      };
    }
  }

  private trackUrlStixObject(url: string, objectId: string): void {
    const ids = this.urlStixObjectIds.get(url) || [];
    if (!ids.includes(objectId)) ids.push(objectId);
    this.urlStixObjectIds.set(url, ids);
  }

  private trackHashStixObject(hash: string, objectId: string): void {
    const ids = this.hashStixObjectIds.get(hash) || [];
    if (!ids.includes(objectId)) ids.push(objectId);
    this.hashStixObjectIds.set(hash, ids);
  }

  // Note ids are random v4 (SDOs have no id-contributing properties), so dedup on the subject ref.
  private hasWhoisNoteFor(subjectId: string): boolean {
    return this.allObjects.some((o) => o.type === "note" && o.object_refs?.[0] === subjectId);
  }

  private addStixObject(obj: StixObject): void {
    this.allObjects.push(obj);
    if (this.parsedObjects[obj.type]) {
      this.parsedObjects[obj.type].push(obj);
    } else {
      this.parsedObjects[obj.type] = [obj];
    }
    if (Array.isArray(this.selectedObjects)) {
      this.selectedObjects.push(obj.id);
    }
  }

  private convertResolutionsToStixObjects(ip: string): void {
    const resolutions = this.relationItems("ip", ip, "resolutions");
    if (!resolutions.length) return;

    const ipObj = this.allObjects.find(
      (o) => (o.type === "ipv4-addr" || o.type === "ipv6-addr") && o.value === ip,
    );
    if (!ipObj) return;

    if (!this.convertedDomains.has(ip)) {
      this.convertedDomains.set(ip, new Set());
    }
    const pairs = this.stixFactory.buildIpResolutionObjects(
      ipObj,
      resolutions,
      this.convertedDomains.get(ip)!,
    );

    // Not addStixObject: resolution objects are only pre-selected while Select All is on.
    for (const { domainObj, observedObj } of pairs) {
      this.allObjects.push(domainObj);
      this.allObjects.push(observedObj);

      if (this.selectAll) {
        this.selectedObjects.push(domainObj.id);
        this.selectedObjects.push(observedObj.id);
      }

      if (!this.parsedObjects["domain-name"]) this.parsedObjects["domain-name"] = [];
      if (!this.parsedObjects["observed-data"]) this.parsedObjects["observed-data"] = [];
      this.parsedObjects["domain-name"].push(domainObj);
      this.parsedObjects["observed-data"].push(observedObj);

      this.trackIpStixObject(ip, domainObj.id);
      this.trackIpStixObject(ip, observedObj.id);
    }

    // Build/update combined pDNS indicator whenever new domains are processed
    if (pairs.length) {
      this.updateCombinedIpDomainIndicator(ip);
    }
  }

  private convertDomainResolutionsToStixObjects(domain: string): void {
    const resolutions = this.relationItems("domain", domain, "resolutions");
    if (!resolutions.length) return;

    const domainObj = this.allObjects.find((o) => o.type === "domain-name" && o.value === domain);
    if (!domainObj) return;

    if (!this.convertedDomainResolutionIps.has(domain)) {
      this.convertedDomainResolutionIps.set(domain, new Set());
    }
    const objs = this.stixFactory.buildDomainResolutionObjects(
      domainObj,
      resolutions,
      this.allObjects,
      this.convertedDomainResolutionIps.get(domain)!,
    );
    for (const obj of objs) {
      this.addStixObject(obj);
      this.trackDomainStixObject(domain, obj.id);
    }
  }

  private convertDomainCommunicatingFilesToStixObjects(domain: string): void {
    const files = this.relationItems("domain", domain, "communicatingFiles");
    if (!files.length) return;

    const domainObj = this.allObjects.find((o) => o.type === "domain-name" && o.value === domain);
    if (!domainObj) return;

    if (!this.convertedDomainCommunicatingFileHashes.has(domain)) {
      this.convertedDomainCommunicatingFileHashes.set(domain, new Set());
    }
    const objs = this.stixFactory.buildDomainCommunicatingFileObjects(
      domainObj,
      files,
      this.allObjects,
      this.convertedDomainCommunicatingFileHashes.get(domain)!,
    );
    for (const obj of objs) {
      this.addStixObject(obj);
      this.trackDomainStixObject(domain, obj.id);
    }
  }

  private convertUrlServingIpToStixObjects(url: string): void {
    const urlObj = this.allObjects.find((o) => o.type === "url" && o.value === url);
    if (!urlObj) return;

    if (!this.convertedUrlServingIps.has(url)) this.convertedUrlServingIps.set(url, new Set());
    const objs = this.stixFactory.buildUrlServingIpObjects(
      urlObj,
      this.vtResultsByUrl.get(url),
      this.allObjects,
      this.convertedUrlServingIps.get(url)!,
    );
    for (const obj of objs) {
      this.addStixObject(obj);
      this.trackUrlStixObject(url, obj.id);
    }
  }

  private trackIpStixObject(ip: string, id: string): void {
    if (!this.ipStixObjectIds.has(ip)) {
      this.ipStixObjectIds.set(ip, []);
    }
    const ids = this.ipStixObjectIds.get(ip)!;
    if (!ids.includes(id)) ids.push(id);
  }

  /** Removes all relationship objects tracked for an IP whose source_ref points to indicatorId. */
  private removeRelationshipsForIndicator(ip: string, indicatorId: string): void {
    const relIds = (this.ipStixObjectIds.get(ip) || [])
      .filter((id) => id.startsWith("relationship--"))
      .filter((id) => this.allObjects.find((o) => o.id === id)?.source_ref === indicatorId);

    for (const relId of relIds) {
      this.allObjects = this.allObjects.filter((o) => o.id !== relId);
      if (this.parsedObjects["relationship"]) {
        this.parsedObjects["relationship"] = this.parsedObjects["relationship"].filter(
          (o: any) => o.id !== relId,
        );
        if (this.parsedObjects["relationship"].length === 0)
          delete this.parsedObjects["relationship"];
      }
      const idx = this.selectedObjects.indexOf(relId);
      if (idx !== -1) this.selectedObjects.splice(idx, 1);
      this.ipStixObjectIds.set(
        ip,
        (this.ipStixObjectIds.get(ip) || []).filter((id) => id !== relId),
      );
    }
  }

  /** Removes any existing indicator for this IP (simple or combined) and creates an updated
   *  combined pDNS indicator covering all accumulated domains for this IP. */
  private updateCombinedIpDomainIndicator(ip: string): void {
    const allDomains = Array.from(this.convertedDomains.get(ip) || []);
    if (allDomains.length === 0) return;

    // Remove any previously tracked indicator for this IP (simple upfront OR prior combined)
    const existingIndicatorId =
      this.combinedIpPdnsIndicatorIds.get(ip) ||
      this.ipStixObjectIds.get(ip)?.find((id) => id.startsWith("indicator--"));

    let oldIndicatorWasSelected = false;
    if (existingIndicatorId) {
      // Track whether the old indicator was selected so we carry that through to the new one
      oldIndicatorWasSelected =
        Array.isArray(this.selectedObjects) && this.selectedObjects.includes(existingIndicatorId);

      // Remove relationships that pointed from the old indicator before removing the indicator itself
      this.removeRelationshipsForIndicator(ip, existingIndicatorId);

      this.allObjects = this.allObjects.filter((o) => o.id !== existingIndicatorId);
      if (this.parsedObjects["indicator"]) {
        this.parsedObjects["indicator"] = this.parsedObjects["indicator"].filter(
          (o: any) => o.id !== existingIndicatorId,
        );
        if (this.parsedObjects["indicator"].length === 0) delete this.parsedObjects["indicator"];
      }
      // Remove old indicator from selectedObjects to avoid orphaned IDs
      if (oldIndicatorWasSelected && Array.isArray(this.selectedObjects)) {
        const idx = this.selectedObjects.indexOf(existingIndicatorId);
        if (idx !== -1) this.selectedObjects.splice(idx, 1);
      }
      // Remove from tracked IDs so we don't accumulate stale entries
      const ids = this.ipStixObjectIds.get(ip) || [];
      this.ipStixObjectIds.set(
        ip,
        ids.filter((id) => id !== existingIndicatorId),
      );
    }

    const combinedIndicator = this.stixFactory.createCombinedIpDomainIndicatorObject(
      ip,
      allDomains,
    );
    this.allObjects.push(combinedIndicator);
    if (!this.parsedObjects["indicator"]) this.parsedObjects["indicator"] = [];
    this.parsedObjects["indicator"].push(combinedIndicator);
    this.combinedIpPdnsIndicatorIds.set(ip, combinedIndicator.id);
    this.trackIpStixObject(ip, combinedIndicator.id);

    // Select the new combined indicator if the old one was selected or selectAll is active
    if ((oldIndicatorWasSelected || this.selectAll) && Array.isArray(this.selectedObjects)) {
      if (!this.selectedObjects.includes(combinedIndicator.id)) {
        this.selectedObjects.push(combinedIndicator.id);
      }
    }

    // Create based-on relationships from the new indicator to each observed-data for this IP
    const observedIds = (this.ipStixObjectIds.get(ip) || []).filter((id) =>
      id.startsWith("observed-data--"),
    );
    for (const obsId of observedIds) {
      const rel = this.stixFactory.createRelationshipObject(combinedIndicator.id, obsId);
      this.allObjects.push(rel);
      if (!this.parsedObjects["relationship"]) this.parsedObjects["relationship"] = [];
      this.parsedObjects["relationship"].push(rel);
      this.trackIpStixObject(ip, rel.id);
      if ((oldIndicatorWasSelected || this.selectAll) && !this.selectedObjects.includes(rel.id)) {
        this.selectedObjects.push(rel.id);
      }
    }
  }

  protected toggleIpExpansion(ip: string): void {
    if (this.expandedIps.has(ip)) {
      this.expandedIps.delete(ip);
    } else {
      this.expandedIps.add(ip);
    }
  }

  protected isIpExpanded(ip: string): boolean {
    return this.expandedIps.has(ip);
  }

  protected getIpsWithResults(): string[] {
    return Array.from(this.vtResultsByIp.keys());
  }

  protected getVtResultForIp(ip: string): VtIpResult {
    return this.vtResultsByIp.get(ip)!;
  }

  protected getIpResultTab(ip: string): string {
    return this.ipResultTabs.get(ip) || "detection";
  }

  // ─── Relation loading (IP / domain / URL) ─────────────────────────────────

  private readonly relationConfig: {
    [K in RelationKind]: Partial<Record<RelationKey, RelationConfig>>;
  } = {
    ip: {
      resolutions: {
        label: "resolutions",
        fetch: (ip, limit, cursor) => this.vtSearchService.vtIpResolutions(ip, limit, cursor),
        afterLoad: (ip) => this.convertResolutionsToStixObjects(ip),
      },
      communicatingFiles: {
        label: "communicating files",
        fetch: (ip, limit, cursor) =>
          this.vtSearchService.vtIpCommunicatingFiles(ip, limit, cursor),
      },
      referrerFiles: {
        label: "referrer files",
        fetch: (ip, limit, cursor) => this.vtSearchService.vtIpReferrerFiles(ip, limit, cursor),
      },
      historicalWhois: {
        label: "historical WHOIS",
        fetch: (ip, limit, cursor) => this.vtSearchService.vtIpHistoricalWhois(ip, limit, cursor),
      },
      historicalSslCerts: {
        label: "historical SSL certs",
        fetch: (ip, limit, cursor) =>
          this.vtSearchService.vtIpHistoricalSslCerts(ip, limit, cursor),
      },
    },
    domain: {
      resolutions: {
        label: "resolutions",
        fetch: (d, limit, cursor) => this.vtSearchService.vtDomainResolutions(d, limit, cursor),
        afterLoad: (d) => this.convertDomainResolutionsToStixObjects(d),
      },
      subdomains: {
        label: "subdomains",
        fetch: (d, limit, cursor) => this.vtSearchService.vtDomainSubdomains(d, limit, cursor),
      },
      communicatingFiles: {
        label: "communicating files",
        fetch: (d, limit, cursor) =>
          this.vtSearchService.vtDomainCommunicatingFiles(d, limit, cursor),
        afterLoad: (d) => this.convertDomainCommunicatingFilesToStixObjects(d),
      },
      referrerFiles: {
        label: "referrer files",
        fetch: (d, limit, cursor) => this.vtSearchService.vtDomainReferrerFiles(d, limit, cursor),
      },
      historicalWhois: {
        label: "historical WHOIS",
        fetch: (d, limit, cursor) => this.vtSearchService.vtDomainHistoricalWhois(d, limit, cursor),
      },
      historicalSslCerts: {
        label: "historical SSL certs",
        fetch: (d, limit, cursor) =>
          this.vtSearchService.vtDomainHistoricalSslCerts(d, limit, cursor),
      },
    },
    // Tier-agnostic; degrade to N/A when unavailable.
    url: {
      servingIp: {
        label: "serving IP",
        fetch: (url) => this.vtSearchService.vtUrlServingIp(url),
        afterLoad: (url) => this.convertUrlServingIpToStixObjects(url),
      },
      hostDomain: {
        label: "host domain",
        fetch: (url) => this.vtSearchService.vtDomainSearch(getUrlSubmittedHost(url)),
      },
    },
  };

  private resultsWithRelations(
    kind: RelationKind,
  ): Map<string, { relations?: Partial<Record<RelationKey, RelationState>> }> {
    return { ip: this.vtResultsByIp, domain: this.vtResultsByDomain, url: this.vtResultsByUrl }[
      kind
    ];
  }

  private relation(kind: RelationKind, value: string, key: RelationKey): RelationState | undefined {
    return this.resultsWithRelations(kind).get(value)?.relations?.[key];
  }

  private relationItems(kind: RelationKind, value: string, key: RelationKey): any[] {
    return this.relation(kind, value, key)?.data?.data ?? [];
  }

  /** True until every relation of this indicator has finished its first load. */
  protected isRelationsTabLoading(kind: RelationKind, value: string): boolean {
    const keys = Object.keys(this.relationConfig[kind]) as RelationKey[];
    return keys.some((key) => this.relation(kind, value, key)?.loading ?? true);
  }

  private async loadRelation(kind: RelationKind, value: string, key: RelationKey): Promise<void> {
    await this.fetchFirstRelationPage(kind, value, key);
    this.relationConfig[kind][key]!.afterLoad?.(value);
  }

  protected async loadMoreRelation(
    kind: RelationKind,
    value: string,
    key: RelationKey,
  ): Promise<void> {
    await this.fetchNextRelationPage(kind, value, key);
    this.relationConfig[kind][key]!.afterLoad?.(value);
  }

  private async loadAllRelations(kind: "ip" | "domain", value: string): Promise<void> {
    const keys = Object.keys(this.relationConfig[kind]) as RelationKey[];
    await Promise.all(keys.map((key) => this.loadRelation(kind, value, key)));
  }

  private async fetchFirstRelationPage(
    kind: RelationKind,
    value: string,
    key: RelationKey,
  ): Promise<void> {
    const { label, fetch } = this.relationConfig[kind][key]!;
    const vtResult = this.resultsWithRelations(kind).get(value);
    if (!vtResult) return;
    if (!vtResult.relations) vtResult.relations = {};
    if (vtResult.relations[key]?.data !== undefined) return;

    const relation: RelationState = { data: null, loading: true, loadingMore: false, cursor: null };
    vtResult.relations[key] = relation;

    try {
      const result = await fetch(value, 40);
      if (result?.data) {
        relation.data = result;
        relation.cursor = result.meta?.cursor || null;
      } else if (result?.message) {
        // Includes the Enterprise-gated 403 case surfaced by the server as a message.
        relation.data = null;
        relation.error = result.message;
      }
    } catch (e) {
      console.error(`Error fetching ${label} for ${value}:`, e);
      relation.error = `Error fetching ${label}: ${e}`;
    } finally {
      relation.loading = false;
    }
  }

  // Appends the next page of results, using the cursor from the previous page.
  private async fetchNextRelationPage(
    kind: RelationKind,
    value: string,
    key: RelationKey,
  ): Promise<void> {
    const { label, fetch } = this.relationConfig[kind][key]!;
    const relation = this.relation(kind, value, key);
    if (!relation?.cursor) return;

    relation.loadingMore = true;

    try {
      const result = await fetch(value, 40, relation.cursor);
      if (result?.data) {
        relation.data.data = [...relation.data.data, ...result.data];
        relation.cursor = result.meta?.cursor || null;
      }
    } catch (e) {
      console.error(`Error fetching more ${label} for ${value}:`, e);
      relation.error = `Error fetching more ${label}: ${e}`;
    } finally {
      relation.loadingMore = false;
    }
  }

  protected onIpTabChange(ip: string, tab: string): void {
    this.ipResultTabs.set(ip, tab);
    if (tab === "relations") this.loadAllRelations("ip", ip);
  }

  // ─── Include/Exclude ────────────────────────────────────────────────────

  protected isIncluded(kind: ResultKind, value: string): boolean {
    return this.includedFor(kind).get(value) ?? true;
  }

  protected toggleIncluded(kind: ResultKind, value: string): void {
    const included = this.includedFor(kind);
    const excludedStore = this.excludedObjectsFor(kind);
    if (this.isIncluded(kind, value)) {
      included.set(value, false);
      const idsToRemove = this.stixObjectIdsFor(kind).get(value) || [];
      const removedObjs = this.allObjects.filter((o) => idsToRemove.includes(o.id));
      excludedStore.set(value, removedObjs);
      this.allObjects = this.allObjects.filter((o) => !idsToRemove.includes(o.id));
      for (const type of Object.keys(this.parsedObjects)) {
        this.parsedObjects[type] = this.parsedObjects[type].filter(
          (o: any) => !idsToRemove.includes(o.id),
        );
        if (this.parsedObjects[type].length === 0) delete this.parsedObjects[type];
      }
    } else {
      included.set(value, true);
      const toRestore = excludedStore.get(value) || [];
      for (const obj of toRestore) {
        this.allObjects.push(obj);
        if (!this.parsedObjects[obj.type]) this.parsedObjects[obj.type] = [];
        this.parsedObjects[obj.type].push(obj);
      }
      excludedStore.delete(value);
    }

    this.rebuildGroupedView();
  }

  // ─── Domain Tab & Expansion ─────────────────────────────────────────────

  protected getDomainsWithResults(): string[] {
    return Array.from(this.vtResultsByDomain.keys());
  }
  protected getVtResultForDomain(domain: string): VtDomainResult {
    return this.vtResultsByDomain.get(domain)!;
  }

  protected toggleDomainExpansion(domain: string): void {
    if (this.expandedDomains.has(domain)) {
      this.expandedDomains.delete(domain);
    } else {
      this.expandedDomains.add(domain);
    }
  }
  protected isDomainExpanded(domain: string): boolean {
    return this.expandedDomains.has(domain);
  }

  protected setDomainResultTab(domain: string, tab: string): void {
    this.domainResultTabs.set(domain, tab);
  }
  protected getDomainResultTab(domain: string): string {
    return this.domainResultTabs.get(domain) || "detection";
  }

  // ─── URL Tab & Expansion ────────────────────────────────────────────────

  protected getUrlsWithResults(): string[] {
    return Array.from(this.vtResultsByUrl.keys());
  }
  protected getVtResultForUrl(url: string): VtUrlResult {
    return this.vtResultsByUrl.get(url)!;
  }

  protected toggleUrlExpansion(url: string): void {
    if (this.expandedUrls.has(url)) {
      this.expandedUrls.delete(url);
    } else {
      this.expandedUrls.add(url);
    }
  }
  protected isUrlExpanded(url: string): boolean {
    return this.expandedUrls.has(url);
  }

  protected setUrlResultTab(url: string, tab: string): void {
    this.urlResultTabs.set(url, tab);
  }
  protected getUrlResultTab(url: string): string {
    return this.urlResultTabs.get(url) || "summary";
  }

  private async loadAllUrlRelations(url: string): Promise<void> {
    await this.loadRelation("url", url, "servingIp");

    const host = getUrlSubmittedHost(url);
    if (host && !isIpHostedUrl(url)) {
      await this.loadRelation("url", url, "hostDomain");
    }
  }

  // ─── Intel Summary ───────────────────────────────────────────────────────

  protected getIntelSummaryText(): string {
    return buildIntelSummaryText({
      ip: this.vtResultsByIp,
      domain: this.vtResultsByDomain,
      url: this.vtResultsByUrl,
      hash: this.vtResultsByHash,
    });
  }

  protected async copyIntelSummary(): Promise<void> {
    const text = this.getIntelSummaryText();
    try {
      await navigator.clipboard.writeText(text);
      this.announcementService.show(
        "Copied",
        "Intel summary copied to clipboard",
        "success",
        false,
      );
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      this.announcementService.show(
        "Copied",
        "Intel summary copied to clipboard",
        "success",
        false,
      );
    }
  }

  /** Sections of the raw VT JSON download per indicator kind, in file order. Empty ones are skipped. */
  private readonly vtDownloadSections: Record<ResultKind, [string, (r: any) => any][]> = {
    hash: [
      ["Hash Result", (r) => r.hashResult?.data],
      ["Hash TTP Result", (r) => r.ttpResult?.data],
    ],
    ip: [
      ["IP Result", (r) => r.ipResult?.data],
      ["Communicating Files", (r) => r.relations?.communicatingFiles?.data],
      ["Historical SSL Certs", (r) => r.relations?.historicalSslCerts?.data],
      ["Historical Whois", (r) => r.relations?.historicalWhois?.data],
      ["Referral Files", (r) => r.relations?.referrerFiles?.data],
      ["Resolutions", (r) => r.relations?.resolutions?.data],
    ],
    domain: [
      ["Domain Result", (r) => r.domainResult?.data],
      ["Resolutions", (r) => r.relations?.resolutions?.data],
      ["Subdomains", (r) => r.relations?.subdomains?.data],
      ["Communicating Files", (r) => r.relations?.communicatingFiles?.data],
      ["Referral Files", (r) => r.relations?.referrerFiles?.data],
      ["Historical Whois", (r) => r.relations?.historicalWhois?.data],
      ["Historical SSL Certs", (r) => r.relations?.historicalSslCerts?.data],
    ],
    url: [["URL Result", (r) => r.urlResult?.data]],
  };

  private resultsFor(kind: ResultKind): Map<string, any> {
    return {
      hash: this.vtResultsByHash,
      ip: this.vtResultsByIp,
      domain: this.vtResultsByDomain,
      url: this.vtResultsByUrl,
    }[kind];
  }

  /** Downloads the raw VT JSON ("vt") or a STIX bundle of the indicator's objects ("stix"),
   *  including objects the user unchecked. */
  protected async download(kind: ResultKind, value: string, type: "vt" | "stix"): Promise<void> {
    const name = kind === "url" ? getUrlHostname(this.vtResultsByUrl.get(value)) || "url" : value;
    const files = [];

    if (type == "vt") {
      const result = this.resultsFor(kind).get(value);
      if (!result || result.hasData === false) return;

      // Wait for relations still loading so the file includes them.
      while (Object.values(result.relations ?? {}).some((r: any) => r?.loading)) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      const vtData: any = {};
      for (const [label, pick] of this.vtDownloadSections[kind]) {
        const data = pick(result);
        if (data) vtData[label] = data;
      }

      if (Object.keys(vtData).length > 0)
        files.push({ name: `${name}.json`, data: JSON.stringify(vtData) });
    } else if (type == "stix") {
      const idsToAdd = this.stixObjectIdsFor(kind).get(value) || [];
      const checkedObjects = this.allObjects.filter((o) => idsToAdd.includes(o.id));
      const uncheckedObjects = this.excludedObjectsFor(kind).get(value) || [];
      const combinedObjects = [...checkedObjects, ...uncheckedObjects];
      const bundle = new Bundle(combinedObjects);
      bundle.id = `bundle--${v4()}`;
      files.push({ name: `${name}-stix.json`, data: JSON.stringify(bundle) });
    }

    if (files.length == 0) return;
    this.downloadFiles(files, value);
  }

  private stixObjectIdsFor(kind: ResultKind): Map<string, string[]> {
    return {
      hash: this.hashStixObjectIds,
      ip: this.ipStixObjectIds,
      domain: this.domainStixObjectIds,
      url: this.urlStixObjectIds,
    }[kind];
  }

  private includedFor(kind: ResultKind): Map<string, boolean> {
    return {
      hash: this.hashIncluded,
      ip: this.ipIncluded,
      domain: this.domainIncluded,
      url: this.urlIncluded,
    }[kind];
  }

  private excludedObjectsFor(kind: ResultKind): Map<string, StixObject[]> {
    return {
      hash: this.hashExcludedObjectsStore,
      ip: this.ipExcludedObjectsStore,
      domain: this.domainExcludedObjectsStore,
      url: this.urlExcludedObjectsStore,
    }[kind];
  }

  private async downloadFiles(
    files: { data: BlobPart; name: string }[],
    _name: unknown,
  ): Promise<void> {
    files.forEach((file: { data: BlobPart; name: string }) => {
      const blob = new Blob([file.data], { type: "application/json" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      link.click();
      window.URL.revokeObjectURL(url);
    });
  }
}
