import { Component, Input, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { faCheck, faClock, faStop } from "@fortawesome/free-solid-svg-icons";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { StatusObject, TaxiiSubmission, TaxiiStatusDetails } from "../../types";

/**
 * Dialog showing the outcome of a TAXII submission: which objects succeeded, which failed and
 * which are still pending.
 */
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

  /**
   * Split the status into its failure, pending and success lists
   */
  ngOnInit(): void {
    this.failure = this.status.failures ?? [];
    this.pending = this.status.pendings ?? [];
    this.success = this.status.successes ?? [];
  }

  /**
   * Get the TAXII status to show
   * @returns the status of a saved submission, or the status itself when the dialog was given one
   * directly
   */
  get status(): TaxiiStatusDetails {
    return "res" in this.submission ? this.submission.res : this.submission;
  }

  /**
   * Get the name to show for the submission
   * @returns the submission's file name, or the status ID when there is no saved submission
   */
  get documentName(): string {
    return "docName" in this.submission ? this.submission.docName : this.status.id;
  }

  /**
   * Close the dialog
   */
  close() {
    this.dialogRef.close({ action: "close" });
  }

  /**
   * Expand or collapse one of the result lists
   * @param cat list to toggle
   */
  toggleShow(cat: keyof typeof this.show) {
    this.show[cat] = !this.show[cat];
  }

  /**
   * Download the submission as a JSON file named after the document
   */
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
