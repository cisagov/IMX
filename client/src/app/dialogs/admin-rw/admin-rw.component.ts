import { AdminCollection, CollectionRoles } from "../../types/admin";
import { inputValue } from "../../shared/utils/admin.utils";
import { Component, OnInit, Input, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { faTrash, faPlus, faBan, faInfoCircle } from "@fortawesome/free-solid-svg-icons";
import { AdminService } from "../../admin-service/admin.service";

/** Dialog for assigning a collection to an API root and editing its readers and writers. */
@Component({
  selector: "app-admin-rw",
  templateUrl: "./admin-rw.component.html",
  styleUrls: ["./admin-rw.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AdminRwComponent implements OnInit {
  @Input() public rw: CollectionRoles = { cId: "", readers: [], writers: [] };
  @Input() public newRW: boolean = false;
  @Input() public collectionTitle: string = "";
  @Input() public collectionsForAllApiRoots: AdminCollection[] = [];
  @Input() public collectionsExisting: AdminCollection[] = [];

  protected readonly faPlus = faPlus;
  protected readonly faTrash = faTrash;
  protected readonly faBan = faBan;
  protected readonly faInfoCircle = faInfoCircle;

  protected useExistingCollection: boolean = false;
  protected existingRoles: string[] = [];

  private rwCidTemp: string = "";

  constructor(
    private readonly activeModal: NgbActiveModal,
    private readonly adminService: AdminService,
  ) {}

  /** Initializes the dialog and loads the available roles. */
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

  /**
   * Gets the existing collections that can be assigned to the API root.
   * @returns The collections that are not assigned to the API root.
   */
  protected collectionsList() {
    const collections: AdminCollection[] = [];

    this.collectionsForAllApiRoots.forEach((c) => {
      if (!this.collectionsExisting.find((ce) => ce.id === c.id)) {
        collections.push(c);
      }
    });

    return collections;
  }

  /**
   * Switches between creating a collection and selecting an existing one.
   * @param useExisting True to select an existing collection, false to create one.
   */
  protected setCollectionMode(useExisting: boolean) {
    this.useExistingCollection = useExisting;
    this.collectionTitle = "";
    this.rw.cId = this.rwCidTemp;
  }

  /**
   * Updates the collection id to match the entered collection title.
   * @param event Input event of the title field.
   */
  protected collectionTitleChange(event: Event) {
    const collection = this.collectionsForAllApiRoots.find((c) => c.title === inputValue(event));

    this.rw.cId = collection ? collection.id : this.rwCidTemp;
  }

  /** Closes the dialog without saving. */
  protected close() {
    const data = {
      type: "cancel",
    };
    this.activeModal.close(data);
  }

  /**
   * Gets the roles selected as readers or writers.
   * @param type Role list to use: `reader` or `writer`.
   * @returns The selected roles.
   */
  protected selectedRoles(type: string): string[] {
    return (type === "reader" ? this.rw?.readers : this.rw?.writers) ?? [];
  }

  /**
   * Checks whether a role is selected as a reader or writer.
   * @param role Role to check.
   * @param type Role list to use: `reader` or `writer`.
   * @returns True when the role is selected.
   */
  protected isSelected(role: string, type: string) {
    return this.selectedRoles(type).includes(role);
  }

  /**
   * Toggles the selection of a role as a reader or writer.
   * @param role Role to select or deselect.
   * @param type Role list to use: `reader` or `writer`.
   */
  protected toggleRole(role: string, type: string) {
    const roles = this.selectedRoles(type);
    const index = roles.indexOf(role);

    if (index >= 0) {
      roles.splice(index, 1);
    } else {
      roles.push(role);
    }
  }

  /**
   * Removes a role from the readers or writers.
   * @param i Position of the role to remove.
   * @param type Role list to use: `reader` or `writer`.
   */
  protected removeRole(i: number, type: string) {
    this.selectedRoles(type).splice(i, 1);
  }

  /**
   * Checks whether all roles are selected as readers or writers.
   * @param type Role list to use: `reader` or `writer`.
   * @returns True when every role is selected.
   */
  protected allSelected(type: string) {
    return (
      this.existingRoles.length > 0 && this.existingRoles.every((r) => this.isSelected(r, type))
    );
  }

  /**
   * Selects all roles as readers or writers, or deselects them when all are selected.
   * @param type Role list to use: `reader` or `writer`.
   */
  protected toggleSelectAll(type: string) {
    const roles = this.selectedRoles(type);

    if (this.allSelected(type)) {
      roles.length = 0;
    } else {
      this.existingRoles.filter((r) => !roles.includes(r)).forEach((r) => roles.push(r));
    }
  }

  /**
   * Gets the label of the role dropdown.
   * @param type Role list to use: `reader` or `writer`.
   * @returns The number of selected roles, or a prompt when none is selected.
   */
  protected toggleLabel(type: string) {
    const count = this.selectedRoles(type).length;
    return count ? `${count} selected` : "Select groups...";
  }

  /** Closes the dialog with the readers and writers of the collection. */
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

  /**
   * Gets the label of the confirm button.
   * @returns `Add` when a collection is being assigned, `Update` otherwise.
   */
  protected addButtonText() {
    return this.newRW ? "Add" : "Update";
  }

  /**
   * Checks whether selecting readers or writers is disabled.
   * @param type Role list to use: `reader` or `writer`.
   * @returns True when the collection does not allow the access.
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
