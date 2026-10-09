import { SelectedBundle, BundleDestination, savedBundleSource } from "../../types/saved-bundles";
import { StixObject } from "../../types/stix";
import { Component, Inject, ChangeDetectionStrategy } from "@angular/core";
import { MatDialogRef, MAT_DIALOG_DATA } from "@angular/material/dialog";
import { StixService } from "../../stix-service.service";
import { Bundle } from "../../models/bundle";
import { AnnouncementService } from "../../announcement-service/announcement-service.service";
import { STIX_OBJECTS_LIST } from "../../models/stix-objects";
import {
  faBan,
  faBackspace,
  faRandom,
  faTrash,
  faReply,
  faSave,
} from "@fortawesome/free-solid-svg-icons";
import { SubmissionsService } from "@app/submissions-service/submissions.service";

export interface SavedBundleData {
  mode: string;
  table: string;
  bundle: SelectedBundle;
}
@Component({
  selector: "app-saved-bundles-dialog",
  templateUrl: "./saved-bundles-dialog.component.html",
  styleUrls: ["./saved-bundles-dialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class SavedBundlesDialogComponent {
  faBan = faBan;
  faDiscard = faBackspace;
  faMerge = faRandom;
  faTrash = faTrash;
  faTransfer = faReply;
  faSave = faSave;

  mode: string = "";
  table: string = "";
  invalidName: string = "";
  activeTab = "jsonViewer";
  guidedUI = false;

  bundleName = "";
  currentBundle: SelectedBundle;
  objects: StixObject[] = [];

  isDiscarding: boolean = false;
  isMerging: boolean = false;

  bundle: Bundle = new Bundle([]);

  constructor(
    public stixService: StixService,
    private readonly announcementService: AnnouncementService,
    private readonly submissions: SubmissionsService,
    public dialogRef: MatDialogRef<SavedBundlesDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: SavedBundleData,
  ) {
    this.mode = data.mode;
    this.table = data.table;
    this.currentBundle = data.bundle;
    if (this.mode !== "Save") {
      const source = savedBundleSource(data.bundle);
      this.bundleName = source.name;
      this.objects = source.bundle;
    }
  }

  invalidBundleName() {
    if (this.stixService.savedBundles.some((bundle) => bundle.name === this.bundleName)) {
      this.invalidName = "Name already in use";
      return true;
    }
    this.invalidName = "";
    return false;
  }

  getStixPreview(): Bundle {
    const source =
      this.mode === "Save"
        ? this.stixService.bundle.objects
        : savedBundleSource(this.currentBundle).bundle;
    return new Bundle(structuredClone(source));
  }

  onNoClick(): void {
    this.dialogRef.close();
  }

  onX(): void {
    this.dialogRef.close();
  }

  async onMergeBundle() {
    this.isMerging = true;

    setTimeout(async () => {
      try {
        await this.addObjectsAsync(this.objects);
      } catch (error) {
        this.announcementService.show(
          "Unexpected error while merging bundle",
          `${error}`,
          "merge-error",
          false,
        );
      } finally {
        this.isMerging = false;
        this.loadVersioning();
        if (!localStorage.getItem("bundle-name")) {
          const bundleName = JSON.stringify({
            bundleName: this.bundleName,
            table: this.table,
          });
          localStorage.setItem("bundle-name", bundleName);

          if (!this.stixService.reportName) this.stixService.setReportName(this.bundleName);
        }
        this.dialogRef.close({ result: "send", bundle: "" });
      }
    });
  }

  async onDiscardBundle() {
    this.isMerging = true;
    this.isDiscarding = true;
    this.loadVersioning();
    const bundleName = JSON.stringify({
      bundleName: this.bundleName,
      table: this.table,
    });

    this.stixService.clearBundle();
    await this.addObjectsAsync(this.objects);

    localStorage.setItem("bundle-name", bundleName);

    if (!this.stixService.reportName) this.stixService.setReportName(this.bundleName);

    this.dialogRef.close({ result: "send", bundle: "clear", objects: this.objects });
  }

  async addObjectsAsync(objects: StixObject[]): Promise<void> {
    const objectsToAdd = objects.map((object) => {
      return { id: object.id, index: this.stixService.imxCacheIndex++, object: object };
    });

    await this.stixService.db.imxCache.bulkPut(objectsToAdd);
    const addedBundle = await this.stixService.db.imxCache.orderBy("index").toArray();
    const newBundle = addedBundle.map((obj) => obj.object);
    this.stixService.bundle.objects = newBundle.filter((obj) =>
      STIX_OBJECTS_LIST.includes(obj.type),
    );
    this.stixService.customObjects = newBundle.filter(
      (obj) => !STIX_OBJECTS_LIST.includes(obj.type),
    );

    this.stixService.imxCacheIndex =
      addedBundle.length > 0 ? addedBundle[addedBundle.length - 1].index + 1 : 1;

    for (let obj of objects) {
      this.stixService.addIdentity(obj);
    }
  }

  onSave(_destination: BundleDestination): void {
    let this_source = {};
    let this_target = {};

    this.dialogRef.close({ source: this_source, target: this_target });
  }

  onTransfer(destination: BundleDestination): void {
    this.dialogRef.close({
      transfer: true,
      table: this.table,
      destination: destination,
      bundle: this.currentBundle,
    });
  }

  onDelete(): void {
    this.dialogRef.close({ delete: true, table: this.table, bundle: this.currentBundle });
  }

  loadVersioning(): void {
    const newVersion = JSON.parse(localStorage.getItem("new_version_objects") ?? "null");
    const source = savedBundleSource(this.currentBundle);
    const newVersionToAdd = source.new_version_objects;
    const discarding = this.isDiscarding;

    if (!newVersionToAdd || newVersionToAdd.length === 0) {
      const submissionId = source.submissionID;

      if (!submissionId) return;

      this.submissions.getSubmissionByID(submissionId).then((res: any) => {
        const result = res.res;
        if (!result.successes) result.successes = [];

        if (result.failures && result.failures.length > 0) {
          const duplicates = result.failures.filter(
            (f: { id: string; message?: string }) =>
              f.message === "duplicate collection/object/version\n",
          );
          if (duplicates && duplicates.length > 0) {
            result["successes"] = [...result.successes, ...duplicates];
          }
        }
        result.successes = result.successes.map((elem: { id: string }) => elem.id);
        if (newVersion && newVersion.length > 0 && !discarding) {
          result.successes.forEach((elem: string) => {
            if (!newVersion.includes(elem)) newVersion.push(elem);
          });
          localStorage.setItem("new_version_objects", JSON.stringify(newVersion));
        } else localStorage.setItem("new_version_objects", JSON.stringify(result.successes));
      });
      return;
    }

    if (discarding || !newVersion || newVersion.length === 0)
      return localStorage.setItem("new_version_objects", JSON.stringify(newVersionToAdd));

    newVersionToAdd.forEach((elem) => {
      if (!newVersion.includes(elem)) newVersion.push(elem);
    });

    return localStorage.setItem("new_version_objects", JSON.stringify(newVersion));
  }
}
