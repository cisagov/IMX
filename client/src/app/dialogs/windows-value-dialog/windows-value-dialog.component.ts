import { Component, Inject, ChangeDetectionStrategy } from "@angular/core";
import { faPlus, faBan } from "@fortawesome/free-solid-svg-icons";
import { MatDialogRef, MAT_DIALOG_DATA } from "@angular/material/dialog";

export interface windowsValueData {
  name: string;
  data: string;
  data_type: string;
}

@Component({
  selector: "app-windows-value-dialog",
  templateUrl: "./windows-value-dialog.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class WindowsValueDialogComponent {
  protected readonly faPlus = faPlus;
  protected readonly faBan = faBan;

  protected name: string = "";
  protected data: string = "";
  protected data_type: string = "";

  protected addEnabled: boolean = false;

  protected readonly dataOptions: string[] = [
    "REG_NONE",
    "REG_SZ",
    "REG_EXPAND_SZ",
    "REG_BINARY",
    "REG_DWORD",
    "REG_DWORD_BIG_ENDIAN",
    "REG_DWORD_LITTLE_ENDIAN",
    "REG_LINK",
    "REG_MULTI_SZ",
    " REG_RESOURCE_LIST",
    "REG_FULL_RESOURCE_DESCRIPTION",
    "REG_RESOURCE_REQUIREMENTS_LIST",
    "REG_QWORD",
    "REG_INVALID_TYPE",
  ];

  constructor(
    private readonly dialogRef: MatDialogRef<WindowsValueDialogComponent>,
    @Inject(MAT_DIALOG_DATA) private readonly passedData: windowsValueData,
  ) {
    this.name = this.passedData.name;
    this.data = this.passedData.data;
    this.data_type = this.passedData.data_type;
  }

  protected cancelModal(): void {
    this.dialogRef.close();
  }

  protected isAddEnabled(): void {
    if (this.name === "" && this.data === "" && this.data_type === "") {
      this.addEnabled = false;
    } else {
      this.addEnabled = true;
    }
  }

  protected onAdd(): void {
    let result: Partial<windowsValueData> = {};

    result["name"] = this.name;
    if (this.data !== "") result["data"] = this.data;
    if (this.data_type !== "") result["data_type"] = this.data_type;

    this.dialogRef.close(result);
  }
}
