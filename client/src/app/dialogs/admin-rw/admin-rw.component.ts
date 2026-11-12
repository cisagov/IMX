import { AdminCollection, CollectionRoles } from "../../types/admin";
import { inputValue } from "../../admin-service/admin.utils";
import { Component, OnInit, Input, ChangeDetectionStrategy } from "@angular/core";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import {
  faTrash,
  faTrashAlt,
  faPlus,
  faBan,
  faInfoCircle,
} from "@fortawesome/free-solid-svg-icons";
import { StixService } from "@app/stix-service.service";
import { EnvService } from "@app/env-service/env.service";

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

  cId: string = "";
  readers: string[] = [];
  writers: string[] = [];

  faPlus = faPlus;
  faTrash = faTrash;
  faTrashAlt = faTrashAlt;
  faBan = faBan;
  faInfoCircle = faInfoCircle;

  rwCidTemp: string = "";
  useExistingCollection: boolean = false;

  existingRoles: string[] = [];

  httpHeaders = new HttpHeaders();

  constructor(
    private readonly httpClient: HttpClient,
    public activeModal: NgbActiveModal,
    public stixService: StixService,
    private readonly envService: EnvService,
  ) {
    this.readers = [];
    this.writers = [];
  }

  ngOnInit(): void {
    this.rwCidTemp = this.rw.cId;
    this.useExistingCollection = false;

    this.rw.readers ??= [];
    this.rw.writers ??= [];

    this.httpHeaders = new HttpHeaders()
      .set("Accept", "application/taxii+json;version=2.1")
      .set("Content-Type", `application/taxii+json;version=2.1`);

    this.httpClient
      .get<any>(this.stixService.getBaseURLs().baseAdminURL + "roles", {
        headers: this.httpHeaders,
        observe: "response",
      })
      .subscribe((resp) => {
        this.existingRoles = resp.body;
      });
  }

  collectionsList() {
    const collections: AdminCollection[] = [];

    this.collectionsForAllApiRoots.forEach((c) => {
      if (!this.collectionsExisting.find((ce) => ce.id === c.id)) {
        collections.push(c);
      }
    });

    return collections;
  }

  setCollectionMode(useExisting: boolean) {
    this.useExistingCollection = useExisting;
    this.collectionTitle = "";
    this.rw.cId = this.rwCidTemp;
  }

  collectionTitleChange(event: Event) {
    const collection = this.collectionsForAllApiRoots.find((c) => c.title === inputValue(event));

    this.rw.cId = collection ? collection.id : this.rwCidTemp;
  }

  close() {
    const data = {
      type: "cancel",
    };
    this.activeModal.close(data);
  }

  selectedRoles(type: string): string[] {
    return (type === "reader" ? this.rw?.readers : this.rw?.writers) ?? [];
  }

  isSelected(role: string, type: string) {
    return this.selectedRoles(type).includes(role);
  }

  toggleRole(role: string, type: string) {
    const roles = this.selectedRoles(type);
    const index = roles.indexOf(role);

    if (index >= 0) {
      roles.splice(index, 1);
    } else {
      roles.push(role);
    }
  }

  removeRole(i: number, type: string) {
    this.selectedRoles(type).splice(i, 1);
  }

  allSelected(type: string) {
    return (
      this.existingRoles.length > 0 && this.existingRoles.every((r) => this.isSelected(r, type))
    );
  }

  toggleSelectAll(type: string) {
    const roles = this.selectedRoles(type);

    if (this.allSelected(type)) {
      roles.length = 0;
    } else {
      this.existingRoles.filter((r) => !roles.includes(r)).forEach((r) => roles.push(r));
    }
  }

  toggleLabel(type: string) {
    const count = this.selectedRoles(type).length;
    return count ? `${count} selected` : "Select groups...";
  }

  add() {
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

  addButtonText() {
    return this.newRW ? "Add" : "Update";
  }

  disableRW(type: string) {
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
