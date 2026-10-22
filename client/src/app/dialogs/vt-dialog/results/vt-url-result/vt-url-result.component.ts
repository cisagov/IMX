import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import {
  faAngleDoubleUp,
  faBan,
  faCaretDown,
  faCheckCircle,
  faDownload,
  faExclamationTriangle,
} from "@fortawesome/free-solid-svg-icons";
import { VtUrlResult } from "../../vt-dialog.types";
import {
  consoleLevelBadgeClass,
  formatFileSize,
  formatResolutionDate,
  formatVtTimestampUtc,
  getDetectionCategory,
  getDetectionDisplayText,
  getUrlAnalysisStats,
  getUrlAttributes,
  getUrlCountry,
  getUrlDetectionResults,
  getUrlFinalUrl,
  getUrlHostname,
  getUrlServingIp,
  getUrlTotalEngines,
} from "../../vt-dialog.utils";

/** One URL's VirusTotal panel: summary, detections and HTTP/page details.
 *  The serving-IP relation is loaded by the dialog; this panel only renders it. */
@Component({
  selector: "app-vt-url-result",
  imports: [CommonModule, FontAwesomeModule],
  templateUrl: "./vt-url-result.component.html",
  styleUrl: "../vt-results.css",
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: "d-block" },
})
export class VtUrlResultComponent {
  @Input({ required: true }) url!: string;
  @Input({ required: true }) result!: VtUrlResult;
  @Input() included = true;
  @Input() expanded = false;
  @Input() tab = "summary";
  @Output() includedChange = new EventEmitter<void>();
  @Output() expandedChange = new EventEmitter<boolean>();
  @Output() tabChange = new EventEmitter<string>();
  @Output() download = new EventEmitter<"vt" | "stix">();

  faAngleDoubleUp = faAngleDoubleUp;
  faBan = faBan;
  faCaretDown = faCaretDown;
  faCheckCircle = faCheckCircle;
  faDownload = faDownload;
  faExclamationTriangle = faExclamationTriangle;

  consoleLevelBadgeClass = consoleLevelBadgeClass;
  formatResolutionDate = formatResolutionDate;
  formatVtTimestampUtc = formatVtTimestampUtc;
  getDetectionCategory = getDetectionCategory;
  getDetectionDisplayText = getDetectionDisplayText;

  private get attributes(): any {
    return getUrlAttributes(this.result);
  }

  detectionResults(): any[] {
    return getUrlDetectionResults(this.result);
  }

  analysisStats() {
    return getUrlAnalysisStats(this.result);
  }
  maliciousCount(): number {
    return this.analysisStats().malicious;
  }
  totalEngines(): number {
    return getUrlTotalEngines(this.result);
  }

  finalUrl(): string {
    return getUrlFinalUrl(this.result);
  }
  hostname(): string {
    return getUrlHostname(this.result);
  }
  servingIp(): string {
    return getUrlServingIp(this.result);
  }
  country(): string {
    return getUrlCountry(this.result);
  }
  statusCode(): number | null {
    return this.attributes?.last_http_response_code ?? null;
  }
  title(): string {
    return this.attributes?.title || "";
  }

  categories(): { vendor: string; category: string }[] {
    const cats = this.attributes?.categories;
    if (!cats) return [];
    return Object.entries(cats).map(([vendor, category]: [string, any]) => ({ vendor, category }));
  }
  categoryValues(): string[] {
    return [...new Set(this.categories().map((c) => c.category))];
  }
  tags(): string[] {
    return this.attributes?.tags ?? [];
  }

  htmlMeta(): { name: string; value: string }[] {
    const meta = this.attributes?.html_meta;
    if (!meta) return [];
    return Object.entries(meta).map(([name, values]: [string, any]) => ({
      name,
      value: Array.isArray(values) ? values.join(", ") : String(values),
    }));
  }
  trackers(): string[] {
    const trackers = this.attributes?.trackers;
    return trackers ? Object.keys(trackers) : [];
  }

  firstSubmission(): number | null {
    return this.attributes?.first_submission_date ?? null;
  }
  lastSubmission(): number | null {
    return this.attributes?.last_submission_date ?? null;
  }
  lastAnalysis(): number | null {
    return this.attributes?.last_analysis_date ?? null;
  }

  responseHeaders(): { name: string; value: string }[] {
    const headers = this.attributes?.last_http_response_headers;
    if (!headers) return [];
    return Object.entries(headers).map(([name, value]: [string, any]) => ({
      name,
      value: String(value),
    }));
  }
  responseSizeDisplay(): string {
    const len = this.attributes?.last_http_response_content_length ?? null;
    return len === null ? "N/A" : formatFileSize(len);
  }

  webTechnologies(): { technology: string; version: string }[] {
    const raw = this.attributes?.["web_technologies"];
    if (!raw) return [];
    const out: { technology: string; version: string }[] = [];
    for (const [technology, entries] of Object.entries(raw as Record<string, any>)) {
      const versions = Array.isArray(entries) ? entries : [entries];
      const version = versions
        .map((e: any) => e?.version)
        .filter(Boolean)
        .join(", ");
      out.push({ technology, version: version || "-" });
    }
    return out;
  }

  cookieCount(): number {
    const cookies = this.attributes?.last_http_response_cookies;
    return cookies ? Object.keys(cookies).length : 0;
  }

  javascriptVariables(): { name: string; type: string; value: string }[] {
    const vars = this.attributes?.javascript_variables;
    if (!Array.isArray(vars)) return [];
    return vars.map((v: any) => ({
      name: v?.name ?? "-",
      type: v?.type ?? "-",
      value: v?.value == null ? "-" : String(v.value),
    }));
  }

  httpTransactions(): {
    url: string;
    status: number | null;
    contentType: string;
    malicious: number;
    total: number;
    date: number | null;
  }[] {
    const attrs = this.attributes;
    if (!attrs) return [];
    const headers = attrs.last_http_response_headers ?? {};
    return [
      {
        url: this.finalUrl(),
        status: attrs.last_http_response_code ?? null,
        contentType: headers["content-type"] || headers["Content-Type"] || "",
        malicious: this.maliciousCount(),
        total: this.totalEngines(),
        date: attrs.last_analysis_date ?? null,
      },
    ];
  }

  consoleMessages(): { sourceFile: string; source: string; level: string; message: string }[] {
    const msgs = this.attributes?.console_messages;
    if (!Array.isArray(msgs)) return [];
    return msgs.map((m: any) => ({
      sourceFile: m?.source_file ?? "",
      source: "Javascript",
      level: (m?.level ?? "").replace("LOG_LEVEL_", "").toLowerCase() || "-",
      message: m?.content ?? "",
    }));
  }
}
