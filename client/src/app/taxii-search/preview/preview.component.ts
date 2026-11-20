import { Component, Input, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { StixObject } from "../../types/stix";
import { editor } from "monaco-editor";

@Component({
  selector: "app-preview",
  standalone: false,
  templateUrl: "./preview.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: "./preview.component.css",
})
export class PreviewComponent {
  @Input() public component!: StixObject;

  protected readonly editorOptions: editor.IStandaloneEditorConstructionOptions = {
    theme: "vs",
    language: "json",
    minimap: {
      enabled: false,
    },
    readOnly: true,
    overviewRulerLanes: 0,
    automaticLayout: true,
    scrollBeyondLastLine: false,
    wordWrap: "on",
  };
  protected json = "";
  protected isLoading = true;

  private objectType = "";

  constructor(private readonly dialogRef: NgbActiveModal) {}

  public ngOnInit() {
    this.json = JSON.stringify(this.component, null, 2);
    this.objectType = this.component.type;

    setTimeout(() => {
      this.isLoading = false;
    }, 100);
  }

  protected getObjectType() {
    const arr = this.objectType.split("-");

    return arr.map((elem) => `${elem.charAt(0).toUpperCase() + elem.slice(1)}`).join(" ");
  }

  protected close() {
    this.dialogRef.close({ action: "close" });
  }
}
