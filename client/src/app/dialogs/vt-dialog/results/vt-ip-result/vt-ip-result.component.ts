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
import { IpRelationKey, RelationState, VtIpResult } from "../../vt-dialog.types";
import { VtHistoricalWhoisComponent } from "../shared/vt-historical-whois/vt-historical-whois.component";
import { VtHttpsCertificateComponent } from "../shared/vt-https-certificate/vt-https-certificate.component";
import { VtRelationSectionComponent } from "../shared/vt-relation-section/vt-relation-section.component";
import {
  detectIpType,
  formatLastAnalysisDate,
  formatResolutionDate,
  formatWhoisDate,
  getDetectionBadgeClass,
  getDetectionBadgeText,
  getDetectionCategory,
  getDetectionDisplayText,
} from "../../vt-dialog.utils";

/** One IP address's VirusTotal panel: detections, details (RDAP, certificate, WHOIS) and
 *  relations. Relation data is loaded by the dialog; this panel only renders it. */
@Component({
  selector: "app-vt-ip-result",
  imports: [
    CommonModule,
    FontAwesomeModule,
    VtHistoricalWhoisComponent,
    VtHttpsCertificateComponent,
    VtRelationSectionComponent,
  ],
  templateUrl: "./vt-ip-result.component.html",
  styleUrl: "../vt-results.css",
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: "d-block" },
})
export class VtIpResultComponent {
  @Input({ required: true }) ip!: string;
  @Input({ required: true }) result!: VtIpResult;
  @Input() included = true;
  @Input() expanded = false;
  @Input() tab = "detection";
  /** True until every relation has finished its first load. */
  @Input() relationsLoading = true;
  @Output() includedChange = new EventEmitter<void>();
  @Output() expandedChange = new EventEmitter<boolean>();
  @Output() tabChange = new EventEmitter<string>();
  @Output() loadMore = new EventEmitter<IpRelationKey>();
  @Output() download = new EventEmitter<"vt" | "stix">();

  protected readonly faAngleDoubleUp = faAngleDoubleUp;
  protected readonly faBan = faBan;
  protected readonly faCaretDown = faCaretDown;
  protected readonly faCheckCircle = faCheckCircle;
  protected readonly faChevronRight = faChevronRight;
  protected readonly faDownload = faDownload;
  protected readonly faExclamationTriangle = faExclamationTriangle;

  protected readonly detectIpType = detectIpType;
  protected readonly formatLastAnalysisDate = formatLastAnalysisDate;
  protected readonly formatResolutionDate = formatResolutionDate;
  protected readonly formatWhoisDate = formatWhoisDate;
  protected readonly getDetectionBadgeClass = getDetectionBadgeClass;
  protected readonly getDetectionBadgeText = getDetectionBadgeText;
  protected readonly getDetectionCategory = getDetectionCategory;
  protected readonly getDetectionDisplayText = getDetectionDisplayText;

  private expandedWhoisRecords: Set<string> = new Set();

  protected relation(key: IpRelationKey): RelationState | undefined {
    return this.result.relations?.[key];
  }

  protected relationItems(key: IpRelationKey): any[] {
    return this.relation(key)?.data?.data ?? [];
  }

  protected hasSectionData(section: "network" | "analysis"): boolean {
    if (!this.result.ipResult?.data?.attributes) {
      return false;
    }

    const attrs = this.result.ipResult.data.attributes;

    switch (section) {
      case "network":
        return !!(attrs.as_owner || attrs.asn || attrs.network || attrs.country);
      case "analysis":
        return !!attrs.last_analysis_stats;
      default:
        return false;
    }
  }

  protected detectionResults(): any[] {
    if (!this.result.ipResult?.data?.attributes?.last_analysis_results) {
      return [];
    }

    const results = Object.entries(this.result.ipResult.data.attributes.last_analysis_results).map(
      ([key, value]: [string, any]) => ({
        engine: key,
        engine_name: value.engine_name,
        result: value.result,
        category: value.category,
      }),
    );

    const categoryPriority: Record<string, number> = {
      malicious: 0,
      suspicious: 1,
      error: 2,
      clean: 3,
    };

    return results.sort((a, b) => {
      const catA = getDetectionCategory(a.result, a.category);
      const catB = getDetectionCategory(b.result, b.category);
      const priorityA = categoryPriority[catA] ?? 3;
      const priorityB = categoryPriority[catB] ?? 3;

      if (priorityA !== priorityB) {
        return priorityA - priorityB;
      }
      return (a.engine_name || a.engine).localeCompare(b.engine_name || b.engine);
    });
  }

  protected toggleWhoisRecord(id: string): void {
    if (this.expandedWhoisRecords.has(id)) {
      this.expandedWhoisRecords.delete(id);
    } else {
      this.expandedWhoisRecords.add(id);
    }
  }

  protected isWhoisRecordExpanded(id: string): boolean {
    return this.expandedWhoisRecords.has(id);
  }
}
