import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from "@angular/core";
import { CommonModule } from "@angular/common";
import { RelationState } from "../../../vt-dialog.types";

/** Loading/error/empty/"Load More" shell around one relation section in the IP and domain
 *  panels. The rows or table are projected in. With `countLabel` the count is shown as a
 *  summary row above the content; without it, the count goes in the header. */
@Component({
  selector: "app-vt-relation-section",
  imports: [CommonModule],
  templateUrl: "./vt-relation-section.component.html",
  styleUrl: "../../vt-results.css",
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { class: "d-block" },
})
export class VtRelationSectionComponent {
  @Input() relation?: RelationState;
  @Input({ required: true }) heading!: string;
  @Input({ required: true }) loadingText!: string;
  @Input({ required: true }) emptyText!: string;
  @Input() countLabel?: string;
  @Output() loadMore = new EventEmitter<void>();

  protected get items(): any[] {
    return this.relation?.data?.data ?? [];
  }
}
