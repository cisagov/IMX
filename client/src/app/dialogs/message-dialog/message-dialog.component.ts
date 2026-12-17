import { Component, OnInit, Input, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { faBan, faCheck } from "@fortawesome/free-solid-svg-icons";

export interface MessageDialogData {
  title?: string;
  message?: string;
  autoConfirm?: boolean;
}

@Component({
  selector: "app-message-dialog",
  templateUrl: "./message-dialog.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class MessageDialogComponent implements OnInit {
  @Input() public messageObj?: MessageDialogData;

  protected readonly faBan = faBan;
  protected readonly faCheck = faCheck;

  constructor(private readonly activeModal: NgbActiveModal) {}

  public ngOnInit(): void {
    if (this.messageObj?.autoConfirm) {
      this.confirm();
    }
  }

  protected close(): void {
    this.activeModal.close("cancel");
  }

  protected confirm(): void {
    this.activeModal.close("confirm");
  }
}
