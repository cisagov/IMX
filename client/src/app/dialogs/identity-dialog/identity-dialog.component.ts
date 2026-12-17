import type { StixObject } from "../../types/stix";
import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { EnvService } from "@app/env-service/env.service";
import { StixService } from "@app/stix-service.service";
import { db } from "@app/db.service";
import { Router } from "@angular/router";
import { faBan, faSearch } from "@fortawesome/free-solid-svg-icons";

type StoredIdentity = StixObject & { name: string };

@Component({
  selector: "app-identity-dialog",
  standalone: false,
  templateUrl: "./identity-dialog.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ["./identity-dialog.component.css"],
})
export class IdentityDialogComponent implements OnInit {
  protected readonly faBan = faBan;
  protected readonly faSearch = faSearch;

  private storedIdentities?: { arr: StoredIdentity[] };
  protected filteredStoredIdentities: StoredIdentity[] = [];
  protected cisaId: string = "";
  private openNewWindow: boolean = false;
  protected searchText: string = "";

  constructor(
    private readonly activeModal: NgbActiveModal,
    private readonly envService: EnvService,
    private readonly stixService: StixService,
    private readonly router: Router,
  ) {}

  public ngOnInit(): void {
    this.loadLocalIdentities();
    this.cisaId = this.envService.getConfigObj("default_identity", "id");
    this.openNewWindow = false;
  }

  private loadLocalIdentities(): void {
    const idStorage = localStorage.getItem("identities");
    if (idStorage) {
      try {
        this.storedIdentities = JSON.parse(idStorage);
        this.filteredStoredIdentities = [...(this.storedIdentities?.arr ?? [])];
      } catch (e) {
        console.error("Error parsing saved identities with message: ", e);
      }
    }
  }

  protected filterIdentities(): void {
    this.filteredStoredIdentities =
      this.storedIdentities?.arr.filter((identity) => {
        if (
          identity.id.toLowerCase().includes(this.searchText.toLowerCase()) ||
          identity.name.toLowerCase().includes(this.searchText.toLowerCase())
        )
          return true;
        return false;
      }) ?? [];
  }

  protected compareIdentity(id: string): boolean {
    return localStorage.getItem("identity") === id;
  }

  protected onCancel(): void {
    this.activeModal.close();
  }

  protected async editObject(stixObject: StixObject): Promise<void> {
    // Set Modified with current time for new_version
    if (stixObject.modified) {
      stixObject.modified = new Date().toISOString();
    }

    this.stixService.objectFromClient = stixObject;
    await db.saveItemBeingEdited(stixObject);

    let url = this.router.serializeUrl(
      this.router.createUrlTree(["/add-component/" + stixObject.type]),
    );

    if (this.openNewWindow) {
      url = url + "?new_version=true";
      window.open(url, "_blank");
    } else {
      // Route using same tab, used for debugging
      this.router.navigate([url], { queryParams: { new_version: true } });
    }
    window.scrollTo(0, 0);

    this.onCancel();
  }

  protected async revokeObject(stixObject: StixObject): Promise<void> {
    // Set Modified with current time for revocation
    if (stixObject.modified) {
      stixObject.modified = new Date().toISOString();
    }

    this.stixService.objectFromClient = stixObject;
    await db.saveItemBeingEdited(stixObject);

    let url = this.router.serializeUrl(
      this.router.createUrlTree(["/add-component/" + stixObject.type]),
    );

    if (this.openNewWindow) {
      url = url + "?revocation=true";
      window.open(url, "_blank");
    } else {
      // Route using same tab, used for debugging
      this.router.navigate([url], { queryParams: { revocation: true } });
    }

    this.onCancel();
  }

  protected removeObject(id: string): void {
    this.stixService.removeFromIdentityLocalStorage(id);
    if (this.compareIdentity(id))
      localStorage.setItem("identity", this.envService.getConfigObj("default_identity", "id"));
    this.loadLocalIdentities();
  }

  protected setMainIdentity(id: string): void {
    return localStorage.setItem("identity", id);
  }

  protected addCISAIdentity(obj: StixObject): void {
    this.stixService.addComponent(obj);
  }
}
