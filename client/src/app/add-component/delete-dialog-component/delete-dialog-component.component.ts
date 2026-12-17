import type { StixObject } from "../../types/stix";
import { Component, OnInit, Inject, ChangeDetectionStrategy, TemplateRef } from "@angular/core";
import { StixService } from "@app/stix-service.service";
import { faArrowLeft, faBan, faRotate, faTrash } from "@fortawesome/free-solid-svg-icons";
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from "@angular/material/dialog";

export interface BundleDeleteData {
  object: StixObject;
  parents: StixObject[];
  reqs: StixObject[];
}

@Component({
  selector: "app-delete-dialog-component",
  templateUrl: "./delete-dialog-component.component.html",
  styleUrl: "./delete-dialog-component.component.css",
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class DeleteDialogComponent implements OnInit {
  protected readonly object: StixObject;
  protected readonly objectId: string = "";
  protected readonly parents: StixObject[] = [];
  protected readonly parentsLength: number = 0;
  private readonly reqs: StixObject[] = [];
  protected deletable: boolean = true;
  protected deleteCount: number = 0;

  protected confirmRef!: MatDialogRef<unknown>;
  protected confirmSkipRef!: MatDialogRef<unknown>;

  protected readonly faArrowLeft = faArrowLeft;
  protected readonly faBan = faBan;
  protected readonly faRotate = faRotate;
  protected readonly faTrash = faTrash;

  constructor(
    protected readonly stixService: StixService,
    private readonly dialogRef: MatDialogRef<DeleteDialogComponent>,
    private readonly matDialog: MatDialog,
    @Inject(MAT_DIALOG_DATA) data: BundleDeleteData,
  ) {
    this.object = data["object"];
    this.objectId = this.object["id"];
    this.parents = [this.object].concat(data["parents"]); //To potentially later display confirmation with ids
    this.parentsLength = this.parents.length;
    this.reqs = data["reqs"];
    this.deleteCount = this.parents.length;
  }

  public ngOnInit(): void {
    if (this.reqs.length > 0) {
      if (this.reqs.includes(this.object)) {
        this.deletable = false;
      }
      for (let obj of this.parents) {
        if (this.reqs.includes(obj)) {
          this.deleteCount--;
        }
      }
    }
  }

  protected close(all?: boolean): void {
    if (all) {
      this.confirmSkipRef.close();
      this.dialogRef.close({ clicked: "closeAll" });
    } else {
      this.dialogRef.close();
    }
  }

  protected delete(all?: boolean): void {
    if (all) {
      this.confirmRef.close();
      this.dialogRef.close({ clicked: "deleteAll", obj: this.object });
    } else {
      this.dialogRef.close({ clicked: "delete", obj: this.object });
    }
  }

  protected update(all?: boolean): void {
    let obj: StixObject = JSON.parse(
      JSON.stringify(this.object).split(this.stixService.origID).join(this.stixService.newID),
    );
    this.stixService.addComponent(obj);

    if (all) {
      this.dialogRef.close({ clicked: "updateAll" });
    } else {
      this.dialogRef.close();
    }
  }

  protected confirm(confirmModal: TemplateRef<unknown>): void {
    this.confirmRef = this.matDialog.open(confirmModal, {
      panelClass: "imx-modal",
      width: "600px",
      maxHeight: "85vh",
    });
  }

  protected confirmSkip(confirmSkipModal: TemplateRef<unknown>): void {
    this.confirmSkipRef = this.matDialog.open(confirmSkipModal, {
      panelClass: "imx-modal",
      width: "600px",
      maxHeight: "85vh",
    });
  }
}
