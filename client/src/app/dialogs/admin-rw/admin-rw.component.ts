import { AdminCollection, CollectionRoles } from "../../types/admin";
import { inputValue } from "../../shared/utils/admin.utils";
import { Component, OnInit, Input, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { faTrash, faPlus, faBan, faInfoCircle } from "@fortawesome/free-solid-svg-icons";
import { AdminService } from "../../admin-service/admin.service";

/**
 * Dialog for one collection's access within an API root: which roles may read it and which may
 * write it.
 *
 * The API root editor opens it to assign a collection, either a new one or one that already
 * exists, or to change the access of one that is already assigned.
 *
 * Closes with `{ type: "add", rw, title, useExistingCollection }`, `{ type: "update", rw }` or `{
 * type: "cancel" }`.
 */
@Component({
  selector: "app-admin-rw",
  templateUrl: "./admin-rw.component.html",
  styleUrls: ["./admin-rw.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AdminRwComponent implements OnInit {
  /** The collection's readers and writers. The dialog edits them in place. */
  @Input() public rw: CollectionRoles = { cId: "", readers: [], writers: [] };
  /** True when a collection is being assigned, false when an assigned one is being changed. */
  @Input() public newRW: boolean = false;
  /** Title of the collection. */
  @Input() public collectionTitle: string = "";
  /** Every collection on the TAXII server. */
  @Input() public collectionsForAllApiRoots: AdminCollection[] = [];
  /** The collections already assigned to this API root. */
  @Input() public collectionsExisting: AdminCollection[] = [];

  protected readonly faPlus = faPlus;
  protected readonly faTrash = faTrash;
  protected readonly faBan = faBan;
  protected readonly faInfoCircle = faInfoCircle;

  /** True when an existing collection is being assigned, false when a new one is being created. */
  protected useExistingCollection: boolean = false;
  /** Every role known to the TAXII server or the OIDC provider. */
  protected existingRoles: string[] = [];

  /**
   * The id the dialog was opened with, restored when an existing collection is no longer picked.
   */
  private rwCidTemp: string = "";

  constructor(
    private readonly activeModal: NgbActiveModal,
    private readonly adminService: AdminService,
  ) {}

  /** Remembers the collection id it was opened with and loads the roles to choose from. */
  public ngOnInit(): void {
    this.rwCidTemp = this.rw.cId;
    this.useExistingCollection = false;

    this.rw.readers ??= [];
    this.rw.writers ??= [];

    this.adminService
      .getAllRoles()
      .then((roles) => {
        this.existingRoles = roles ?? [];
      })
      .catch((err: unknown) => {
        console.error("Failed to retrieve roles", err);
      });
  }

  /** The existing collections that can still be assigned: those not already in this API root. */
  protected collectionsList() {
    const collections: AdminCollection[] = [];

    this.collectionsForAllApiRoots.forEach((c) => {
      if (!this.collectionsExisting.find((ce) => ce.id === c.id)) {
        collections.push(c);
      }
    });

    return collections;
  }

  /** Switches between creating a collection and picking an existing one, clearing the title. */
  protected setCollectionMode(useExisting: boolean) {
    this.useExistingCollection = useExisting;
    this.collectionTitle = "";
    this.rw.cId = this.rwCidTemp;
  }

  /**
   * Uses the id of the existing collection with the typed title, or the original id when there is
   * none.
   */
  protected collectionTitleChange(event: Event) {
    const collection = this.collectionsForAllApiRoots.find((c) => c.title === inputValue(event));

    this.rw.cId = collection ? collection.id : this.rwCidTemp;
  }

  /** Closes the dialog without changing anything. */
  protected close() {
    const data = {
      type: "cancel",
    };
    this.activeModal.close(data);
  }

  /** The roles chosen as readers, or as writers. */
  protected selectedRoles(type: string): string[] {
    return (type === "reader" ? this.rw?.readers : this.rw?.writers) ?? [];
  }

  /** Whether a role is among the readers, or the writers. */
  protected isSelected(role: string, type: string) {
    return this.selectedRoles(type).includes(role);
  }

  /** Adds a role to the readers or writers, or takes it out if it is there. */
  protected toggleRole(role: string, type: string) {
    const roles = this.selectedRoles(type);
    const index = roles.indexOf(role);

    if (index >= 0) {
      roles.splice(index, 1);
    } else {
      roles.push(role);
    }
  }

  /** Takes one role out of the readers or writers. */
  protected removeRole(i: number, type: string) {
    this.selectedRoles(type).splice(i, 1);
  }

  /** Whether every known role is among the readers, or the writers. */
  protected allSelected(type: string) {
    return (
      this.existingRoles.length > 0 && this.existingRoles.every((r) => this.isSelected(r, type))
    );
  }

  /** Selects every known role, or clears the selection when all are already selected. */
  protected toggleSelectAll(type: string) {
    const roles = this.selectedRoles(type);

    if (this.allSelected(type)) {
      roles.length = 0;
    } else {
      this.existingRoles.filter((r) => !roles.includes(r)).forEach((r) => roles.push(r));
    }
  }

  /** Text of the role dropdown: how many are selected, or a prompt when none are. */
  protected toggleLabel(type: string) {
    const count = this.selectedRoles(type).length;
    return count ? `${count} selected` : "Select groups...";
  }

  /** Closes the dialog with the collection's access, as an addition or an update. */
  protected add() {
    let data = {};

    if (this.newRW) {
      data = {
        type: "add",
        rw: this.rw,
        title: this.collectionTitle,
        useExistingCollection: this.useExistingCollection,
      };
    } else {
      data = {
        type: "update",
        rw: this.rw,
      };
    }
    this.activeModal.close(data);
  }

  /** Label of the confirm button. */
  protected addButtonText() {
    return this.newRW ? "Add" : "Update";
  }

  /**
   * Whether readers, or writers, cannot be chosen because the collection itself does not allow
   * reading, or writing.
   */
  protected disableRW(type: string) {
    const thisCollection = this.collectionsExisting.find((c) => c.id === this.rw.cId);

    if (thisCollection && !thisCollection.can_read && type === "reader") {
      return true;
    }

    if (thisCollection && !thisCollection.can_write && type === "writer") {
      return true;
    }

    return false;
  }
}
