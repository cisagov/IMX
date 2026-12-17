import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { StixService } from "@app/stix-service.service";
import { faBan, faCheck } from "@fortawesome/free-solid-svg-icons";

@Component({
  selector: "app-report-modal",
  templateUrl: "./report-modal.component.html",
  styleUrls: [
    "./report-modal.component.css",
    "../bundle.component.css",
    "../../dashboard/dashboard.component.css",
    "../../app.component.css",
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ReportModalComponent implements OnInit {
  protected readonly faBan = faBan;
  protected readonly faCheck = faCheck;

  protected reportName: string = "";

  constructor(
    private readonly stixService: StixService,
    private readonly activeModal: NgbActiveModal,
  ) {}

  public ngOnInit(): void {
    this.reportName = this.stixService.reportName;
  }

  protected saveReportName(): void {
    this.stixService.setReportName(this.reportName);
    this.activeModal.close();
  }

  protected closeModal(): void {
    this.activeModal.close();
  }

  private determineReportName(): string {
    if (this.stixService.reportName) return this.stixService.reportName;
    else {
      let report = this.stixService.bundle.objects.find((elem) => elem.type === "report");
      let docName = report
        ? report.name.replaceAll(" ", "_") +
          `${localStorage.getItem("evidence") ? "_" + localStorage.getItem("evidence") : ""}`
        : "";

      return docName || "Unnamed Report";
    }
  }
}
