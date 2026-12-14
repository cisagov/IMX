import { SelectedBundle, savedBundleSource } from "../../types/saved-bundles";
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
import { SavedBundlesService } from "../saved-bundles-service/saved-bundles.service";
import { EnvService } from "../../env-service/env.service";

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
  protected faBan = faBan;
  protected faDiscard = faBackspace;
  protected faMerge = faRandom;
  protected faTrash = faTrash;
  protected faTransfer = faReply;
  protected faSave = faSave;

  protected mode: string = "";
  protected invalidName: string = "";
  protected activeTab: string = "jsonViewer";
  protected bundleName: string = "";

  protected guidedUI: boolean = false;
  protected isDiscarding: boolean = false;
  protected isMerging: boolean = false;

  private currentBundle: SelectedBundle;
  private objects: StixObject[] = [];

  constructor(
    private readonly stixService: StixService,
    private readonly announcementService: AnnouncementService,
    private readonly submissions: SubmissionsService,
    private readonly savedBundlesService: SavedBundlesService,
    private readonly envService: EnvService,
    private readonly dialogRef: MatDialogRef<SavedBundlesDialogComponent>,
    @Inject(MAT_DIALOG_DATA) private readonly data: SavedBundleData,
  ) {
    this.mode = data.mode;
    this.currentBundle = data.bundle;
    if (this.mode !== "Save") {
      const source = savedBundleSource(data.bundle);

      let tempObjects: StixObject[] = source.bundle;
      if (!Array.isArray(source.bundle)) {
        tempObjects = JSON.parse(source.bundle);
      }

      this.bundleName = source.name;
      this.objects = tempObjects;
    }
  }

  protected async invalidBundleName(): Promise<void> {
    const name = this.bundleName;
    const taken = await this.savedBundlesService.isNameTaken(name, this.envService.getUsername());

    if (name === this.bundleName) this.invalidName = taken ? "Name already in use" : "";
  }

  protected getStixPreview(): Bundle {
    const source =
      this.mode === "Save"
        ? this.stixService.bundle.objects
        : savedBundleSource(this.currentBundle).bundle;
    return new Bundle(structuredClone(source));
  }

  protected onDelete(): void {
    this.dialogRef.close({ delete: true, bundle: this.currentBundle });
  }

  protected async onDiscardBundle(): Promise<void> {
    this.isMerging = true;
    this.isDiscarding = true;
    this.loadVersioning();
    const bundleName = JSON.stringify({
      bundleName: this.bundleName,
    });

    this.stixService.clearBundle();
    await this.addObjectsAsync(this.objects);

    localStorage.setItem("bundle-name", bundleName);

    if (!this.stixService.reportName) this.stixService.setReportName(this.bundleName);

    this.dialogRef.close({ result: "send", bundle: "clear", objects: this.objects });
  }

  protected async onMergeBundle(): Promise<void> {
    this.isMerging = true;

    setTimeout(async () => {
      try {
        await this.addObjectsAsync(this.objects);
      } catch (error) {
        this.announcementService.show(
          "Unexpected error while merging bundle",
          `${error}`,
          "error",
          false,
        );
      } finally {
        this.isMerging = false;
        this.loadVersioning();
        if (!localStorage.getItem("bundle-name")) {
          const bundleName = JSON.stringify({
            bundleName: this.bundleName,
          });
          localStorage.setItem("bundle-name", bundleName);

          if (!this.stixService.reportName) this.stixService.setReportName(this.bundleName);
        }
        this.dialogRef.close({ result: "send", bundle: "" });
      }
    });
  }

  protected onX(): void {
    this.dialogRef.close();
  }

  // Private Functions

  private async addObjectsAsync(objects: StixObject[]): Promise<void> {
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

  private loadVersioning(): void {
    let newVersion: any = JSON.parse(localStorage.getItem("new_version_objects") ?? "null");
    const source: any = savedBundleSource(this.currentBundle);
    const newVersionToAdd: any[] = JSON.parse(source.new_version_objects);
    const discarding: boolean = this.isDiscarding;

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
    else if (newVersionToAdd.length !== 0) {
      newVersionToAdd.forEach((elem: any) => {
        if (!newVersion.includes(elem)) newVersion.push(elem);
      });
    }

    return localStorage.setItem("new_version_objects", JSON.stringify(newVersion));
  }
}
