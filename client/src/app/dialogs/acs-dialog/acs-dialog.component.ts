import { isStixObject, type StixObject } from "../../types/stix";
import { isJsonObject, type JsonObject } from "../../types/domain";
import { Component, Input, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import {
  faInfoCircle,
  faPlus,
  faTrash,
  faAngleDown,
  faAngleUp,
  faCheck,
} from "@fortawesome/free-solid-svg-icons";
import { acs_enums } from "../analyst1-dialog/acs-types";
import { StixService } from "@app/stix-service.service";
import { TaxiiService } from "@app/taxii-service/taxii.service";
import { EnvService } from "@app/env-service/env.service";
import { MatAutocompleteModule } from "@angular/material/autocomplete";
import { STIX_OBJECTS_LIST } from "@app/models/stix-objects";
import {
  storeAcsDestination,
  tlpForDestination,
  tlpMarkingIdForDestination,
} from "@app/shared/acs/acs-destination";
import {
  ACS_EXTENSION_ID,
  AcsEditor,
  type AcsDetails,
  type AcsMarking,
} from "@app/shared/acs/acs-editor";

/** Which parts of the form are expanded. */
export interface AcsDialogView {
  configureOption: boolean;
  showAccessPriv: boolean;
  showFurtherSharing: boolean;
}

/**
 * Lets another dialog run the ACS form for its own purpose instead of marking the bundle.
 * The caller owns the form and the marking it produces: nothing is loaded from or applied to the
 * bundle, and the dialog stays open until the caller closes it.
 */
export interface AcsDialogFlow {
  /** The form state; it outlives the dialog, so the next opening shows the same marking. */
  editor: AcsEditor;
  /** What is expanded; kept by the caller so the next opening looks the way this one was left. */
  view: AcsDialogView;
  /** Text of the button that goes on with the marking. */
  applyLabel: string;
  /** Go on with the marking the form describes. */
  apply(): void | Promise<void>;
  /** Go on without a marking. */
  skip(): void | Promise<void>;
  /** Whether the caller is still working on the last choice. */
  isBusy(): boolean;
}

@Component({
  selector: "app-acs-dialog",
  templateUrl: "./acs-dialog.component.html",
  styleUrls: ["../../bundle/bundle.component.css", "./acs-dialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AcsDialogComponent {
  @Input() public custom: boolean = false;
  @Input() public customAcs: Record<string, AcsDetails> = {};
  /** Set by a dialog that runs the form for its own flow; unset when marking the bundle. */
  @Input() public flow?: AcsDialogFlow;

  protected acs = new AcsEditor();

  protected view: AcsDialogView = {
    configureOption: false,
    showAccessPriv: false,
    showFurtherSharing: false,
  };

  private readonly customFields = {
    nationalities: [] as string[],
  };

  protected readonly acs_enums = acs_enums;
  private isResetNeeded: boolean = false;

  protected readonly faInfoCircle = faInfoCircle;
  protected readonly faPlus = faPlus;
  protected readonly faTrash = faTrash;
  protected readonly faAngleDown = faAngleDown;
  protected readonly faAngleUp = faAngleUp;
  protected readonly faCheck = faCheck;

  protected isLoading: boolean = false;

  constructor(
    private readonly activeModal: NgbActiveModal,
    protected readonly stixService: StixService,
    protected readonly taxiiService: TaxiiService,
    private readonly envService: EnvService,
    private readonly matAutocomplete: MatAutocompleteModule,
  ) {}

  public ngOnInit(): void {
    if (this.flow) {
      this.acs = this.flow.editor;
      this.view = this.flow.view;
      return;
    }

    this.acs.filterFormalDetermination();

    this.prepopulateAcsForm();
    if (!this.custom) {
      this.acs.updateDestination();
    }
  }

  private prepopulateAcsForm(): void {
    const stored = localStorage.getItem("user-acs");
    let candidate: unknown = this.customAcs?.[ACS_EXTENSION_ID];
    if (!this.custom && stored) {
      try {
        const marking: unknown = JSON.parse(stored);
        candidate = isStixObject(marking) ? marking.extensions?.[ACS_EXTENSION_ID] : undefined;
      } catch {
        candidate = undefined;
      }
    }
    this.acs.load(candidate);

    const control = isJsonObject(candidate) ? candidate["control_set"] : undefined;
    const nationalities = isJsonObject(control) ? control["permitted_nationalities"] : undefined;
    if (this.custom && Array.isArray(nationalities))
      this.customFields.nationalities = nationalities.filter(
        (item): item is string => typeof item === "string",
      );

    // A custom marking keeps whatever it holds; otherwise the form follows the destination.
    this.acs.determineDestination(!this.custom);
  }

  protected expandAccessPrivilege(): void {
    this.view.showAccessPriv = !this.view.showAccessPriv;
  }

  protected expandFurtherSharing(): void {
    this.view.showFurtherSharing = !this.view.showFurtherSharing;
  }

  protected cancel(): void {
    if (this.flow) this.activeModal.dismiss();
    else this.closeStixConfig(null, null);
  }

  protected closeStixConfig(data: AcsMarking | null, tlp: string | null): void {
    this.activeModal.close({ acs: data, tlp: tlp });
  }

  protected generateAcs(): void {
    const storedIdentity = localStorage.getItem("identity");
    const createdByRef = storedIdentity
      ? storedIdentity
      : this.envService.getConfigObj("default_identity", "id");

    const extraControlSet: JsonObject = {};
    if (this.custom && this.customFields.nationalities.length > 0)
      extraControlSet["permitted_nationalities"] = this.customFields.nationalities;

    const acs = this.acs.buildMarking(createdByRef, extraControlSet);
    if (this.custom) this.keepCustomDetails(acs.extensions[ACS_EXTENSION_ID]);

    this.applyAcs(acs);
  }

  /** A custom marking keeps the identifying details it came with and takes no AIS authority. */
  private keepCustomDetails(details: AcsDetails): void {
    const source = this.customAcs[ACS_EXTENSION_ID];
    for (const key of [
      "identifier",
      "create_date_time",
      "responsible_entity_custodian",
      "responsible_entity_originator",
    ] as const) {
      const value = source[key];
      if (value) details[key] = value;
      else delete details[key];
    }
    delete details.authority_reference;
  }

  private filterTlp(o: StixObject): StixObject {
    if (!o.object_marking_refs) return o;

    const tlp1 = this.stixService.getTlpOptions("v1").map((tlp) => tlp.value);
    const tlp2 = this.stixService.getTlpOptions("v2").map((tlp) => tlp.value);

    o.object_marking_refs = o.object_marking_refs.filter((id: string) => {
      if (tlp1.includes(id) || tlp2.includes(id)) return false;

      return true;
    });

    return o;
  }

  private filterTlpFromReport(o: StixObject): void {
    if (!o.object_refs) o.object_refs = [];

    const tlp1 = this.stixService.getTlpOptions("v1").map((tlp) => tlp.value);
    const tlp2 = this.stixService.getTlpOptions("v2").map((tlp) => tlp.value);

    o.object_refs = o.object_refs.filter(
      (ref: string) => !tlp1.includes(ref) && !tlp2.includes(ref),
    );
  }

  private async applyAcs(acs: AcsMarking): Promise<void> {
    try {
      let tlp = "";

      if (!this.custom) {
        this.isLoading = true;

        if (acs) {
          acs.extensions[ACS_EXTENSION_ID].responsible_entity_custodian = "USA.DHS.NCCIC";

          let selected_acs_id = acs.id;

          if (!this.custom) {
            const storedAcs = localStorage.getItem("user-acs");

            //Find previously added ACS from the modal
            if (storedAcs) {
              const userDefinedAcs: unknown = JSON.parse(storedAcs);

              if (isStixObject(userDefinedAcs))
                await this.stixService.removeComponent(userDefinedAcs.id);
            }
          }

          await this.stixService.addComponent(acs);

          if (!this.custom) {
            let newBundle = await this.stixService.db.imxCache.orderBy("index").toArray();

            const storedVersions = localStorage.getItem("new_version_objects");
            const newVersion: unknown = storedVersions ? JSON.parse(storedVersions) : [];

            newBundle.forEach((obj) => {
              let o = obj.object;

              const storedIdentity = localStorage.getItem("identity");

              if (
                o.type !== "marking-definition" &&
                o.id !== this.envService.getConfigObj("default_identity", "id") &&
                (o.created_by_ref == this.envService.getConfigObj("default_identity", "id") ||
                  (storedIdentity && o.created_by_ref == storedIdentity) ||
                  !o.created_by_ref)
              ) {
                if (!o.object_marking_refs) {
                  o.object_marking_refs = [];
                } else {
                  o.object_marking_refs = o.object_marking_refs.filter(
                    (marking_ref: string | number) => !this.stixService.acsMarkings[marking_ref],
                  );
                }

                o.object_marking_refs.push(selected_acs_id);

                if (Array.isArray(newVersion) && newVersion.includes(o.id))
                  o.modified = new Date().toISOString();

                //Apply TLP appropriately

                tlp = tlpForDestination(this.acs.config.destination);

                if (tlp) {
                  const tlpId = tlpMarkingIdForDestination(this.acs.config.destination);

                  this.filterTlp(o);

                  if (!o.object_marking_refs) o.object_marking_refs = [];

                  if (tlpId) o.object_marking_refs.push(tlpId);

                  if (o.type === "report") {
                    this.filterTlpFromReport(o);
                    if (tlpId) o.object_refs?.push(tlpId);
                  }
                }
              }
            });

            await this.stixService.db.imxCache.bulkPut(newBundle);
            //Update the in-memory bundle now so the bundle view shows the marking once the modal closes
            const objects = newBundle.map((obj) => obj.object);
            this.stixService.bundle.objects = objects.filter((obj) =>
              STIX_OBJECTS_LIST.includes(obj.type),
            );
            this.stixService.customObjects = objects.filter(
              (obj) => !STIX_OBJECTS_LIST.includes(obj.type),
            );
            storeAcsDestination(acs.id, this.acs.config.destination);
            localStorage.setItem("user-acs", JSON.stringify(acs));
          }
        }
      }
      this.isResetNeeded = false;
      this.closeStixConfig(acs, tlp);
    } catch (e) {
      console.error(e);
      this.isResetNeeded = false;
      this.closeStixConfig(null, null);
    } finally {
      this.isLoading = false;
    }
  }
}
