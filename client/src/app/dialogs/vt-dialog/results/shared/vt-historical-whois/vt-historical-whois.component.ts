import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { faChevronRight } from "@fortawesome/free-solid-svg-icons";
import { RelationState } from "../../../vt-dialog.types";
import { getWhoisEmail, getWhoisOrganization, getWhoisRawText } from "../../../vt-dialog.utils";
import { VtRelationSectionComponent } from "../vt-relation-section/vt-relation-section.component";

/** "Historical Whois Lookups" relation section shared by the IP and domain panels. */
@Component({
  selector: "app-vt-historical-whois",
  imports: [CommonModule, FontAwesomeModule, VtRelationSectionComponent],
  templateUrl: "./vt-historical-whois.component.html",
  styleUrl: "../../vt-results.css",
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: "d-block" },
})
export class VtHistoricalWhoisComponent {
  @Input() relation?: RelationState;
  /** What the lookups are for, used in the empty-state text ("IP address", "domain"). */
  @Input({ required: true }) subject!: string;
  @Output() loadMore = new EventEmitter<void>();

  protected readonly faChevronRight = faChevronRight;

  protected readonly getWhoisEmail = getWhoisEmail;
  protected readonly getWhoisOrganization = getWhoisOrganization;
  protected readonly getWhoisRawText = getWhoisRawText;

  private expandedWhoisRecords: Set<string> = new Set();

  protected get items(): any[] {
    return this.relation?.data?.data ?? [];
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
