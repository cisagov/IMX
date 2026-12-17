import { Component, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { STIX_OBJECTS } from "@app/models/stix-objects";
import { StixService } from "@app/stix-service.service";

@Component({
  selector: "app-objects-modal",
  templateUrl: "./objects-modal.component.html",
  styleUrls: [
    "./objects-modal.component.css",
    "../../dashboard/dashboard.component.css",
    "../../app.component.css",
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ObjectsModalComponent {
  protected activeTab: string = "sdo";
  protected readonly stixObjects = STIX_OBJECTS;
  protected readonly fallbackIcon: string =
    "assets/icons/stix2_custom_object_icon_tiny_round_v1.svg";

  constructor(
    protected readonly modal: NgbActiveModal,
    private readonly stixService: StixService,
  ) {}

  protected iconFor(type: string): string {
    return `assets/icons/stix2_${type.replaceAll("-", "_")}_icon_tiny_round_v1.png`;
  }

  protected changeTab(tab: string): void {
    this.activeTab = tab;
  }

  protected close(type: string | null = null): void {
    if (type) {
      this.stixService.currentType = type;
    }

    window.scrollTo(0, 0);
    this.modal.close();
  }
}
