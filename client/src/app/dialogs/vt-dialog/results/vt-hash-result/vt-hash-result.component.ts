import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import {
  faAngleDoubleUp,
  faBan,
  faCaretDown,
  faCheckCircle,
  faChevronRight,
  faDownload,
  faExclamationTriangle,
} from "@fortawesome/free-solid-svg-icons";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { VtHashResult } from "../../vt-dialog.types";
import {
  aggregateTtps,
  formatFileSize,
  formatLastAnalysisDate,
  formatSigmaRuleForCopy,
  getDetectionCategory,
  getDetectionDisplayText,
  getHashType,
  getIdsResults,
  getIdsSeverityBadgeClass,
  getSigmaRules,
  getSigmaSeverityBadgeClass,
  getSortedDetections,
  objectHasKeys,
} from "../../vt-dialog.utils";

/** One file hash's VirusTotal panel: detections, TTPs, crowdsourced IDS and Sigma rules. */
@Component({
  selector: "app-vt-hash-result",
  imports: [CommonModule, FontAwesomeModule],
  templateUrl: "./vt-hash-result.component.html",
  styleUrl: "../vt-results.css",
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: "d-block" },
})
export class VtHashResultComponent {
  @Input({ required: true }) hash!: string;
  @Input({ required: true }) result!: VtHashResult;
  @Input() included = true;
  @Input() expanded = false;
  /** Full Sigma YAML by rule id, fetched by the dialog after the search. */
  @Input() sigmaFullRules: Map<string, string> = new Map();
  @Output() includedChange = new EventEmitter<void>();
  @Output() expandedChange = new EventEmitter<boolean>();
  @Output() download = new EventEmitter<"vt" | "stix">();

  protected readonly faAngleDoubleUp = faAngleDoubleUp;
  protected readonly faBan = faBan;
  protected readonly faCaretDown = faCaretDown;
  protected readonly faCheckCircle = faCheckCircle;
  protected readonly faChevronRight = faChevronRight;
  protected readonly faDownload = faDownload;
  protected readonly faExclamationTriangle = faExclamationTriangle;

  protected readonly formatFileSize = formatFileSize;
  protected readonly formatLastAnalysisDate = formatLastAnalysisDate;
  protected readonly getDetectionCategory = getDetectionCategory;
  protected readonly getDetectionDisplayText = getDetectionDisplayText;
  protected readonly getHashType = getHashType;
  protected readonly getIdsSeverityBadgeClass = getIdsSeverityBadgeClass;
  protected readonly getSigmaSeverityBadgeClass = getSigmaSeverityBadgeClass;
  protected readonly objectHasKeys = objectHasKeys;

  protected idsSeverityFilter = "all";
  protected sigmaSeverityFilter = "all";
  private expandedIdsRules: Set<string> = new Set();
  private expandedSigmaRules: Set<string> = new Set();

  constructor(private readonly announcementService: AnnouncementService) {}

  protected sortedDetections(): any[] {
    return getSortedDetections(this.result);
  }

  protected ttps(): any[] {
    return aggregateTtps([this.result]);
  }

  // --- Crowdsourced IDS Rules helpers ---

  protected idsResults(): any[] {
    return getIdsResults(this.result);
  }

  protected idsStats(): { high: number; medium: number; low: number; info: number } {
    const rules = this.idsResults();
    const stats = { high: 0, medium: 0, low: 0, info: 0 };
    for (const rule of rules) {
      const severity = rule.alert_severity?.toLowerCase();
      if (typeof severity === "string" && Object.hasOwn(stats, severity)) {
        stats[severity as keyof typeof stats]++;
      }
    }
    return stats;
  }

  protected filteredIdsResults(): any[] {
    const allResults = this.idsResults();
    if (this.idsSeverityFilter === "all") {
      return allResults;
    }
    return allResults.filter((rule: any) => rule.alert_severity === this.idsSeverityFilter);
  }

  protected setIdsSeverityFilter(severity: string): void {
    this.idsSeverityFilter = severity;
    // Collapse all expanded rules when filter changes
    this.expandedIdsRules.clear();
  }

  protected getIdsRuleId(hash: string, index: number): string {
    return hash + "-ids-" + index;
  }

  protected toggleIdsRule(ruleId: string): void {
    if (this.expandedIdsRules.has(ruleId)) {
      this.expandedIdsRules.delete(ruleId);
    } else {
      this.expandedIdsRules.add(ruleId);
    }
  }

  protected isIdsRuleExpanded(ruleId: string): boolean {
    return this.expandedIdsRules.has(ruleId);
  }

  protected idsTotalCount(): number {
    const stats = this.idsStats();
    return stats.high + stats.medium + stats.low + stats.info;
  }

  protected async copyIdsRule(ruleRaw: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(ruleRaw);
      this.announcementService.show("Copied", "IDS rule copied to clipboard", "success", false);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = ruleRaw;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      this.announcementService.show("Copied", "IDS rule copied to clipboard", "success", false);
    }
  }

  // --- Sigma Rules helpers ---

  protected sigmaRules(): any[] {
    return getSigmaRules(this.result);
  }

  protected sigmaRuleStats(): {
    critical: number;
    high: number;
    medium: number;
    low: number;
    informational: number;
  } {
    const rules = this.sigmaRules();
    const stats = { critical: 0, high: 0, medium: 0, low: 0, informational: 0 };
    for (const rule of rules) {
      const level = rule.rule_level?.toLowerCase();
      if (typeof level === "string" && Object.hasOwn(stats, level)) {
        stats[level as keyof typeof stats]++;
      }
    }
    return stats;
  }

  protected sigmaTotalCount(): number {
    return this.sigmaRules().length;
  }

  protected filteredSigmaRules(): any[] {
    const allRules = this.sigmaRules();
    if (this.sigmaSeverityFilter === "all") {
      return allRules;
    }
    return allRules.filter(
      (rule: any) => rule.rule_level?.toLowerCase() === this.sigmaSeverityFilter,
    );
  }

  protected setSigmaSeverityFilter(severity: string): void {
    this.sigmaSeverityFilter = severity;
    this.expandedSigmaRules.clear();
  }

  protected getSigmaRuleId(hash: string, index: number): string {
    return hash + "-sigma-" + index;
  }

  protected toggleSigmaRule(ruleId: string): void {
    if (this.expandedSigmaRules.has(ruleId)) {
      this.expandedSigmaRules.delete(ruleId);
    } else {
      this.expandedSigmaRules.add(ruleId);
    }
  }

  protected isSigmaRuleExpanded(ruleId: string): boolean {
    return this.expandedSigmaRules.has(ruleId);
  }

  protected async copySigmaRule(rule: any): Promise<void> {
    const fullRule = this.sigmaFullRules.get(rule.rule_id);
    const text = fullRule ?? formatSigmaRuleForCopy(rule);
    try {
      await navigator.clipboard.writeText(text);
      this.announcementService.show("Copied", "Sigma rule copied to clipboard", "success", false);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      this.announcementService.show("Copied", "Sigma rule copied to clipboard", "success", false);
    }
  }

  protected getSigmaFullRule(ruleId: string): string | null {
    return this.sigmaFullRules.get(ruleId) ?? null;
  }
}
