import { AdminCollection, CollectionRoles } from "../../types/admin";
import { inputValue } from "../../shared/utils/admin.utils";
import { Component, OnInit, Input, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { faTrash, faPlus, faBan, faInfoCircle } from "@fortawesome/free-solid-svg-icons";
import { AdminService } from "../../admin-service/admin.service";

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

  public ngOnInit(): void {
    this.rwCidTemp = this.rw.cId;
    this.useExistingCollection = false;

    this.rw.readers ??= [];
    this.rw.writers ??= [];

    this.adminService
      .getAdminRoles()
      .then((roles) => {
        this.existingRoles = roles ?? [];
      })
      .catch((err: unknown) => {
        console.error("Failed to retrieve roles", err);
      });
  }

  protected collectionsList() {
    const collections: AdminCollection[] = [];

    this.collectionsForAllApiRoots.forEach((c) => {
      if (!this.collectionsExisting.find((ce) => ce.id === c.id)) {
        collections.push(c);
      }
    });

    return collections;
  }

  protected setCollectionMode(useExisting: boolean) {
    this.useExistingCollection = useExisting;
    this.collectionTitle = "";
    this.rw.cId = this.rwCidTemp;
  }

  protected collectionTitleChange(event: Event) {
    const collection = this.collectionsForAllApiRoots.find((c) => c.title === inputValue(event));

    this.rw.cId = collection ? collection.id : this.rwCidTemp;
  }

  protected close() {
    const data = {
      type: "cancel",
    };
    this.activeModal.close(data);
  }

  protected selectedRoles(type: string): string[] {
    return (type === "reader" ? this.rw?.readers : this.rw?.writers) ?? [];
  }

  protected isSelected(role: string, type: string) {
    return this.selectedRoles(type).includes(role);
  }

  protected toggleRole(role: string, type: string) {
    const roles = this.selectedRoles(type);
    const index = roles.indexOf(role);

    if (index >= 0) {
      roles.splice(index, 1);
    } else {
      roles.push(role);
    }
  }

  protected removeRole(i: number, type: string) {
    this.selectedRoles(type).splice(i, 1);
  }

  protected allSelected(type: string) {
    return (
      this.existingRoles.length > 0 && this.existingRoles.every((r) => this.isSelected(r, type))
    );
  }

  protected toggleSelectAll(type: string) {
    const roles = this.selectedRoles(type);

    if (this.allSelected(type)) {
      roles.length = 0;
    } else {
      this.existingRoles.filter((r) => !roles.includes(r)).forEach((r) => roles.push(r));
    }
  }

  protected toggleLabel(type: string) {
    const count = this.selectedRoles(type).length;
    return count ? `${count} selected` : "Select groups...";
  }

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

  protected addButtonText() {
    return this.newRW ? "Add" : "Update";
  }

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
