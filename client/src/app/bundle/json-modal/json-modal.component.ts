import { StixObject } from "../../types/stix";
import { MispSearchResult } from "../../types/misp";
import { Component, Input, OnInit, ViewChild, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { MispResultComponent } from "@app/misp-dialog/misp-result/misp-result.component";
import { MispService } from "@app/misp-service/misp.service";
import { Bundle } from "@app/models/bundle";
import { EnvService } from "@app/env-service/env.service";
import { VtDialogCache } from "@app/dialogs/vt-dialog/vt-dialog.types";
import { editor } from "monaco-editor";
import { faEdit, faPlus, faTrash } from "@fortawesome/free-solid-svg-icons";

@Component({
  selector: "app-json-modal",
  templateUrl: "./json-modal.component.html",
  styleUrls: [
    "./json-modal.component.css",
    "../../dashboard/dashboard.component.css",
    "../../app.component.css",
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class JsonModalComponent implements OnInit {
  @ViewChild(MispResultComponent) private readonly mispResultComponent!: MispResultComponent;

  @Input({ required: true }) public component!: StixObject;
  @Input() public objectType: string = "";
  @Input() public disableEditObject!: (obj: StixObject) => boolean;
  @Input() public vtIndicator: string = "";
  @Input() public vtIndicatorType: "hash" | "ip" | "domain" | "url" | null = null;
  @Input() public vtCachedData: VtDialogCache | null = null;
  @Input() public mispResults: MispSearchResult[] | null = null;
  @Input() public mispEligible: boolean = false;

  protected readonly faEdit = faEdit;
  protected readonly faPlus = faPlus;
  protected readonly faTrash = faTrash;

  public activeTab: "json" | "vt" | "misp" = "json";

  protected get showVtTab(): boolean {
    return this.vtIndicatorType !== null && this.vtIndicator !== "";
  }

  protected get showMispTab(): boolean {
    return this.mispEligible;
  }

  protected onVtDataLoaded(data: VtDialogCache): void {
    this.vtCachedData = data;
  }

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
  protected json: string = "";
  protected isLoading: boolean = true;

  constructor(
    private readonly dialogRef: NgbActiveModal,
    private readonly envService: EnvService,
    private readonly announcementService: AnnouncementService,
    private readonly mispService: MispService,
  ) {}

  public ngOnInit(): void {
    this.json = JSON.stringify(this.component, null, 2);
    setTimeout(() => {
      this.isLoading = false;
    }, 100);
  }

  protected handleVtObjectsSelected(objects: StixObject[]): void {
    this.dialogRef.close({ action: "vtImport", objects });
  }

  protected remove(): void {
    this.dialogRef.close({ action: "delete", object: this.component });
  }

  protected edit(): void {
    this.dialogRef.close({ action: "edit", object: this.component });
  }

  protected custom(): void {
    this.dialogRef.close({ action: "custom", object: this.component });
  }

  private capitalize(string: string): string {
    return string.charAt(0).toUpperCase() + string.slice(1);
  }

  protected switchTab(tab: "json" | "vt" | "misp"): void {
    this.activeTab = tab;
    if (tab == "misp") {
      if (!this.mispResults) {
        let indicators = this.mispService.buildIndicatorString(this.component);

        const classification = this.mispService.validateAndClassifyInputs(indicators);
        this.mispService
          .searchMisp(this.mispService.mapClassification(classification))
          .then((res) => {
            this.mispResults = res;
          })
          .catch((e) => {
            this.announcementService.show("Error retrieving from MISP", e, "error", false);
          });
      }
    }
  }

  protected importMisp(): void {
    const objects = this.mispResultComponent.emitStix();

    if (objects.length < 1) {
      this.announcementService.show(
        "No Event was selected to import",
        "No object was selected to import. Please select at least one event and object to import",
        "warning",
        false,
      );
      return;
    }

    const tempBundle = new Bundle(objects);
    this.dialogRef.close({ action: "mispImport", selectedObjects: tempBundle });
  }

  protected close(): void {
    this.dialogRef.close({ action: "close" });
  }
}
