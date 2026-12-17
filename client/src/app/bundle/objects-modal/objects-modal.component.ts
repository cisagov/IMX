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
  activeTab = "sdo";
  stixObjects = STIX_OBJECTS;
  fallbackIcon = "assets/icons/stix2_custom_object_icon_tiny_round_v1.svg";

  constructor(
    public modal: NgbActiveModal,
    public stixService: StixService,
  ) {}

  iconFor(type: string) {
    return `assets/icons/stix2_${type.replaceAll("-", "_")}_icon_tiny_round_v1.png`;
  }

  changeTab(tab: string) {
    this.activeTab = tab;
  }

  close(type: string | null = null) {
    if (type) {
      this.stixService.currentType = type;
    }

    window.scrollTo(0, 0);
    this.modal.close();
  }
}
