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
import { DomainRelationKey, RelationState, VtDomainResult } from "../../vt-dialog.types";
import { VtHistoricalWhoisComponent } from "../shared/vt-historical-whois/vt-historical-whois.component";
import { VtHttpsCertificateComponent } from "../shared/vt-https-certificate/vt-https-certificate.component";
import { VtRelationSectionComponent } from "../shared/vt-relation-section/vt-relation-section.component";
import {
  formatCertificateDN,
  formatResolutionDate,
  formatWhoisDate,
  getDetectionBadgeClass,
  getDetectionBadgeText,
  getDetectionCategory,
  getDetectionDisplayText,
} from "../../vt-dialog.utils";

/** One domain's VirusTotal panel: detections, details (DNS, certificate, RDAP) and relations.
 *  Relation data is loaded by the dialog; this panel only renders it. */
@Component({
  selector: "app-vt-domain-result",
  imports: [
    CommonModule,
    FontAwesomeModule,
    VtHistoricalWhoisComponent,
    VtHttpsCertificateComponent,
    VtRelationSectionComponent,
  ],
  templateUrl: "./vt-domain-result.component.html",
  styleUrl: "../vt-results.css",
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: "d-block" },
})
export class VtDomainResultComponent {
  @Input({ required: true }) domain!: string;
  @Input({ required: true }) result!: VtDomainResult;
  @Input() included = true;
  @Input() expanded = false;
  @Input() tab = "detection";
  /** True until every relation has finished its first load. */
  @Input() relationsLoading = true;
  @Output() includedChange = new EventEmitter<void>();
  @Output() expandedChange = new EventEmitter<boolean>();
  @Output() tabChange = new EventEmitter<string>();
  @Output() loadMore = new EventEmitter<DomainRelationKey>();
  @Output() download = new EventEmitter<"vt" | "stix">();

  protected readonly faAngleDoubleUp = faAngleDoubleUp;
  protected readonly faBan = faBan;
  protected readonly faCaretDown = faCaretDown;
  protected readonly faCheckCircle = faCheckCircle;
  protected readonly faChevronRight = faChevronRight;
  protected readonly faDownload = faDownload;
  protected readonly faExclamationTriangle = faExclamationTriangle;

  protected readonly formatCertificateDN = formatCertificateDN;
  protected readonly formatResolutionDate = formatResolutionDate;
  protected readonly formatWhoisDate = formatWhoisDate;
  protected readonly getDetectionBadgeClass = getDetectionBadgeClass;
  protected readonly getDetectionBadgeText = getDetectionBadgeText;
  protected readonly getDetectionCategory = getDetectionCategory;
  protected readonly getDetectionDisplayText = getDetectionDisplayText;

  private expandedWhoisRecords: Set<string> = new Set();

  private get attributes(): any {
    return this.result.domainResult?.data?.attributes;
  }

  protected relation(key: DomainRelationKey): RelationState | undefined {
    return this.result.relations?.[key];
  }

  protected relationItems(key: DomainRelationKey): any[] {
    return this.relation(key)?.data?.data ?? [];
  }

  protected detectionResults(): any[] {
    if (!this.attributes?.last_analysis_results) return [];
    const results = this.attributes.last_analysis_results;
    return Object.entries(results)
      .map(([engine, data]: [string, any]) => ({ engine, ...data }))
      .sort((a, b) => {
        const order: any = { malicious: 0, suspicious: 1, harmless: 2, undetected: 3 };
        return (order[a.category] ?? 4) - (order[b.category] ?? 4);
      });
  }

  protected categories(): { vendor: string; category: string }[] {
    const cats = this.attributes?.categories;
    if (!cats) return [];
    return Object.entries(cats).map(([vendor, category]: [string, any]) => ({ vendor, category }));
  }

  protected popularityRanks(): { source: string; rank: number }[] {
    const ranks = this.attributes?.popularity_ranks;
    if (!ranks) return [];
    return Object.entries(ranks).map(([source, data]: [string, any]) => ({
      source,
      rank: data.rank,
    }));
  }

  protected dnsRecords(): any[] {
    return this.attributes?.last_dns_records ?? [];
  }

  protected whois(): string {
    return this.attributes?.whois ?? "";
  }

  protected lastHttpsCertificate(): any {
    return this.attributes?.last_https_certificate ?? null;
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
