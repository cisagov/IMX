import { StixObject } from "../../types/stix";
import { MispSearchResult } from "../../types/misp";
import { Component, Input, OnInit, ViewChild, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { MispResultComponent } from "@app/misp-dialog/misp-result/misp-result.component";
import { MispService } from "@app/misp-service/misp.service";
import { Bundle } from "@app/models/bundle";
import { EnvService } from "@app/env-service/env.service";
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
  @ViewChild(MispResultComponent) mispResultComponent!: MispResultComponent;

  @Input({ required: true }) component!: StixObject;
  @Input() objectType = "";
  @Input() disableEditObject!: (obj: any) => boolean;
  @Input() vtIndicator: string = "";
  @Input() vtIndicatorType: "hash" | "ip" | "domain" | "url" | null = null;
  @Input() vtCachedData: any = null;
  @Input() mispResults: MispSearchResult[] | null = null;
  @Input() mispEligible = false;

  faEdit = faEdit;
  faPlus = faPlus;
  faTrash = faTrash;

  activeTab: "json" | "vt" | "misp" = "json";

  get showVtTab(): boolean {
    return this.vtIndicatorType !== null && this.vtIndicator !== "";
  }

  get showMispTab() {
    return this.mispEligible;
  }

  onVtDataLoaded(data: any) {
    this.vtCachedData = data;
  }

  editorOptions: editor.IStandaloneEditorConstructionOptions = {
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
  json = "";
  isLoading = true;

  constructor(
    public dialogRef: NgbActiveModal,
    public envService: EnvService,
    private announcementService: AnnouncementService,
    private mispService: MispService,
  ) {}

  ngOnInit() {
    this.json = JSON.stringify(this.component, null, 2);
    setTimeout(() => {
      this.isLoading = false;
    }, 100);
  }

  handleVtObjectsSelected(objects: any[]) {
    this.dialogRef.close({ action: "vtImport", objects });
  }

  remove() {
    this.dialogRef.close({ action: "delete", object: this.component });
  }

  edit() {
    this.dialogRef.close({ action: "edit", object: this.component });
  }

  custom() {
    this.dialogRef.close({ action: "custom", object: this.component });
  }

  capitalize(string: string) {
    return string.charAt(0).toUpperCase() + string.slice(1);
  }

  switchTab(tab: "json" | "vt" | "misp") {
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

  importMisp() {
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

  close() {
    this.dialogRef.close({ action: "close" });
  }
}
