import { Component, Input, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { faCheck, faClock, faStop } from "@fortawesome/free-solid-svg-icons";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { StatusObject, TaxiiSubmission, TaxiiStatusDetails } from "../../types";

@Component({
  selector: "app-submission-info",
  standalone: false,
  templateUrl: "./submission-info.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: [
    "./submission-info.component.css",
    "../../taxii-search.component.css",
    "../../../dashboard/dashboard.component.css",
  ],
})
export class SubmissionInfoComponent implements OnInit {
  @Input() submission!: TaxiiSubmission | TaxiiStatusDetails;
  @Input() search = false;

  faClock = faClock;
  faCheck = faCheck;
  faStop = faStop;

  success: StatusObject[] = [];
  failure: StatusObject[] = [];
  pending: StatusObject[] = [];

  show = {
    success: true,
    failure: true,
    pending: true,
  };

  constructor(public dialogRef: NgbActiveModal) {}

  ngOnInit(): void {
    this.failure = this.status.failures ?? [];
    this.pending = this.status.pendings ?? [];
    this.success = this.status.successes ?? [];
  }

  get status(): TaxiiStatusDetails {
    return "res" in this.submission ? this.submission.res : this.submission;
  }

  get documentName(): string {
    return "docName" in this.submission ? this.submission.docName : this.status.id;
  }

  close() {
    this.dialogRef.close({ action: "close" });
  }

  toggleShow(cat: keyof typeof this.show) {
    this.show[cat] = !this.show[cat];
  }

  async downloadFile() {
    const blob = new Blob([JSON.stringify(this.submission, null, 2)], { type: "application/json" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = this.documentName;
    link.click();
    window.URL.revokeObjectURL(url);
  }
}
