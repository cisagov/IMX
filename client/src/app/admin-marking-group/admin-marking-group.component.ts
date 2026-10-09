import { firstValueFrom } from "rxjs";
import { toApiError } from "../types/api";
import { AdminCollection, AdminRoot, AdminUser } from "../types/admin";
import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { EnvService } from "../env-service/env.service";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { StixService } from "../stix-service.service";
import { AnnouncementService } from "../announcement-service/announcement-service.service";
import { faCheck, faExclamationTriangle, faPlus } from "@fortawesome/free-solid-svg-icons";
import { AdminService } from "../admin-service/admin.service";

type CuiMarking = {
  control?: unknown;
  categories?: string[];
  subcategories?: string[];
  disseminations?: string[];
};
type Marking = { id: string; extensions: Record<string, CuiMarking> };
type GroupUser = string | AdminUser;
type GroupMarking = string | Marking;

type Group = {
  name: string;
  markings: GroupMarking[];
  users: GroupUser[];
};

@Component({
  selector: "app-admin-marking-group",
  templateUrl: "./admin-marking-group.component.html",
  styleUrls: ["./admin-marking-group.component.css", "../dashboard/dashboard.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AdminMarkingGroupComponent implements OnInit {
  faExclamationTriangle = faExclamationTriangle;
  faCheck = faCheck;
  faPlus = faPlus;

  imxHttpHeaders = new HttpHeaders();
  taxiiHttpHeaders = new HttpHeaders();

  api = "";
  collection: AdminCollection | null = null;

  apiRoots: string[] = [];
  collections = new Map<string, AdminCollection[]>();

  enabled = false;

  loading = false;
  saving = false;

  groups: Group[] = [];

  page = 1;

  editing = false;
  editingGroup: Group = { name: "", markings: [], users: [] };

  nextMarkingDef: string | null = null;
  markingDefinitions: Marking[] = [];
  users: GroupUser[] = [];

  unfilteredUnaddedMarkingDefs: GroupMarking[] = [];
  unfilteredUnaddedUsers: GroupUser[] = [];

  unfilteredAddedMarkingDefs: GroupMarking[] = [];
  unfilteredAddedUsers: GroupUser[] = [];

  unaddedMarkingDefs: GroupMarking[] = [];
  unaddedUsers: GroupUser[] = [];

  selectedMarkingDefs: GroupMarking[] = [];
  selectedUsers: GroupUser[] = [];

  selectedAddedUsers: GroupUser[] = [];
  selectedAddedMarkingDefs: GroupMarking[] = [];

  constructor(
    private readonly envService: EnvService,
    private readonly httpClient: HttpClient,
    public readonly stixService: StixService,
    private readonly announcementService: AnnouncementService,
    private readonly adminService: AdminService,
  ) {}

  ngOnInit() {
    this.imxHttpHeaders = new HttpHeaders()
      .set("Accept", "application/json")
      .set("Content-Type", `application/json`);

    this.taxiiHttpHeaders = new HttpHeaders()
      .set("Accept", "application/taxii+json;version=2.1")
      .set("Content-Type", `application/taxii+json;version=2.1`);

    this.initialize();
  }

  async initialize() {
    await this.envService.checkAuth("/admin");

    this.loading = true;

    await this.getApiRoots();

    const found = await this.getDestinationRootCollection();

    if (found) {
      this.enabled = true;

      await this.getGroups();
      await this.getUsers();
      this.markingDefinitions = await this.getCUI();
    }

    this.loading = false;
  }

  /**
   * Search whether IMX has been configured to assign API Root and Collection for CUI.
   * @returns Promise that resolves with boolean value of whether API Root and Collection has been saved previously or not
   */
  async getDestinationRootCollection() {
    try {
      const result = await this.stixService.getCuiRootAndCollections();

      if (result.api && result.collection) {
        const collectionId = result.collection.id;
        const foundCollection = this.collections
          .get(result.api)
          ?.find((coll) => coll.id == collectionId);

        if (this.apiRoots?.includes(result.api) && foundCollection) {
          this.api = result.api;
          this.collection = foundCollection;

          return true;
        }
      }

      return false;
    } catch (error) {
      const _e = toApiError(error);
      return false;
    }
  }

  /**
   * Searches all available API Roots and pushes it to apiRoots array
   * @returns Promise that returns boolean value whether API Roots has been able to be retrieved or not.
   */
  async getApiRoots(): Promise<boolean> {
    try {
      const roots = await firstValueFrom(
        this.httpClient.get<AdminRoot[]>(
          this.stixService.getBaseURLs().baseAdminURL + "api-roots",
          { headers: this.taxiiHttpHeaders },
        ),
      );
      this.apiRoots = roots.map((root) => root.fragment);
      this.collections.clear();
      await Promise.all(this.apiRoots.map((fragment) => this.getCollections(fragment)));
      return true;
    } catch (error) {
      this.announcementService.show(
        "Failed to retrieve API Roots",
        toApiError(error).message,
        "error",
        false,
      );
      return false;
    }
  }

  async getCollections(apiRoot: string): Promise<boolean> {
    try {
      const result = await firstValueFrom(
        this.httpClient.get<{ collections?: AdminCollection[] }>(
          `${this.stixService.getBaseURLs().baseAdminURL}api-root/${apiRoot}/collections`,
          { headers: this.taxiiHttpHeaders },
        ),
      );
      this.collections.set(apiRoot, result.collections ?? []);
      return true;
    } catch {
      this.collections.set(apiRoot, []);
      return false;
    }
  }

  setApiRoot(_event: Event) {
    this.collection = null;
  }

  /**
   * Set API Root and Collection destination where CUI Marking Definition objects are stored.
   */
  async setApiCollectionDestination() {
    await this.envService.checkAuth("/admin");
    this.loading = true;
    this.saving = true;

    const body = {
      api: this.api,
      collection: this.collection,
    };

    this.httpClient
      .post(`${this.envService.imxServerUrl}/cui`, body, { headers: this.imxHttpHeaders })
      .subscribe({
        next: async (_resp: any) => {
          try {
            this.loading = false;
            this.saving = false;
            this.enabled = true;

            await this.getGroups();

            this.markingDefinitions = await this.getCUI();

            this.announcementService.show(
              "Saved API Root and Collection",
              `Saved destination API Root and Collection for CUI Marking Definitions`,
              "success",
              false,
            );
          } catch (error) {
            const err = toApiError(error);
            this.announcementService.show(
              "Failed to assign API Root and Collection",
              `Something went wrong when trying to assign API Root and Collection for all future CUI marking-definition objects. Error: ${err.message ? err.message : JSON.stringify(err)}`,
              "error",
              false,
            );
            this.loading = false;
            this.saving = false;
          }
        },
        error: (err) => {
          this.announcementService.show(
            "Failed to assign API Root and Collection",
            `Something went wrong when trying to assign API Root and Collection for all future CUI marking-definition objects. Error: ${err.message ? err.message : JSON.stringify(err)}`,
            "error",
            false,
          );
          this.loading = false;
          this.saving = false;
        },
      });
  }

  async getGroups(): Promise<boolean> {
    try {
      const result = await firstValueFrom(
        this.httpClient.get<Group[]>(`${this.stixService.getBaseURLs().baseAdminURL}groups`, {
          headers: this.taxiiHttpHeaders,
        }),
      );
      this.groups = Array.isArray(result) ? result : [];
      return true;
    } catch (error) {
      this.announcementService.show(
        "Could not retrieve groups",
        toApiError(error).message,
        "error",
        false,
      );
      this.groups = [];
      return false;
    }
  }

  async getUsers(): Promise<boolean> {
    try {
      await this.envService.checkAuth("/admin");
      const url = `${this.stixService.getBaseURLs().baseAdminURL}users`;
      const result = await firstValueFrom(
        this.httpClient.get<AdminUser[]>(url, { headers: this.taxiiHttpHeaders }),
      );
      this.users = Array.isArray(result) ? result : [];
      const userSet = new Set(
        this.users.map((user) => (typeof user === "string" ? user : user.user)),
      );
      const users = await this.adminService.getUsers();
      this.users.push(...users.filter((user) => !userSet.has(user.user)));
      return true;
    } catch (error) {
      this.announcementService.show(
        "Could not retrieve users",
        `Failed to retrieve users. ${toApiError(error).message}`,
        "error",
        false,
      );
      this.users = [];
      return false;
    }
  }

  async getCUI(next: string | null = null): Promise<Marking[]> {
    if (!this.collection) return [];
    try {
      await this.envService.checkAuth("/admin");
      const headers = new HttpHeaders()
        .set("Accept", "application/taxii+json;version=2.1")
        .set(
          "Authorization",
          `Basic ${btoa(this.stixService.taxiiServer.username + ":" + this.stixService.taxiiServer.password)}`,
        );
      const token = next ? `&next=${encodeURIComponent(next)}` : "";
      const url = `${this.stixService.getBaseURLs().baseTaxiiURL}${this.api}/collections/${this.collection.id}/objects/?match[type]=marking-definition&limit=64${token}`;
      const result = await firstValueFrom(
        this.httpClient.get<{ objects?: Marking[]; more?: boolean; next?: string }>(url, {
          headers,
        }),
      );
      this.nextMarkingDef = result.more && result.next ? result.next : null;
      return (result.objects ?? []).filter(
        (item) => !!item.extensions?.["extension-definition--dff17fb3-edcb-4f99-ad1b-4b751c95738a"],
      );
    } catch (error) {
      this.announcementService.show(
        "Failed to retrieve Marking Definitions",
        toApiError(error).message,
        "error",
        false,
      );
      return [];
    }
  }

  async getNextMarkingDef() {
    const markDefs = await this.getCUI(this.nextMarkingDef);

    this.markingDefinitions = [...this.markingDefinitions, ...markDefs];
    this.unaddedMarkingDefs = this.markingDefinitions.filter(
      (md) => !this.editingGroup.markings.includes(md.id),
    );
  }

  async nextPage(editing = false, index: number | null = null) {
    await this.envService.checkAuth("/admin");
    this.editing = editing;

    if (editing && index !== null && this.groups[index]) {
      this.editingGroup = this.groups[index];

      this.unaddedMarkingDefs = this.markingDefinitions.filter(
        (md) => !this.editingGroup.markings.includes(md.id),
      );
      this.unaddedUsers = this.users.filter(
        (user) => !this.editingGroup.users.includes(typeof user === "string" ? user : user.user),
      );
    } else {
      this.editingGroup = {
        name: "",
        markings: [],
        users: [],
      };

      this.unaddedMarkingDefs = [...this.markingDefinitions];

      this.unaddedUsers = [...this.users];
    }

    this.page = 2;
  }

  async prevPage() {
    await this.getGroups();
    this.page = 1;
    this.resetValues();
  }

  resetValues() {
    this.editingGroup = { name: "", markings: [], users: [] };
    this.editing = false;
  }

  selectUnaddedUser(user: GroupUser) {
    if (this.selectedUsers.includes(user)) {
      this.selectedUsers = this.selectedUsers.filter((usr) => usr !== user);
    } else {
      this.selectedUsers.push(user);
    }
  }

  selectAddedUser(user: GroupUser) {
    if (this.selectedAddedUsers.includes(user)) {
      this.selectedAddedUsers = this.selectedAddedUsers.filter((usr) => usr !== user);
    } else {
      this.selectedAddedUsers.push(user);
    }
  }

  selectUnaddedMarkingDef(markingDef: GroupMarking) {
    if (this.selectedMarkingDefs.includes(markingDef)) {
      this.selectedMarkingDefs = this.selectedMarkingDefs.filter((mdef) => mdef !== markingDef);
    } else {
      this.selectedMarkingDefs.push(markingDef);
    }
  }

  selectAddedMarkingDef(markingDef: GroupMarking) {
    if (this.selectedAddedMarkingDefs.includes(markingDef)) {
      this.selectedAddedMarkingDefs = this.selectedAddedMarkingDefs.filter(
        (mdef) => mdef !== markingDef,
      );
    } else {
      this.selectedAddedMarkingDefs.push(markingDef);
    }
  }

  selectUser(user: GroupUser, users: GroupUser[]) {
    if (users.includes(user)) {
      users = users.filter((usr) => usr !== user);
    } else {
      users.push(user);
    }
  }

  addUsers() {
    this.editingGroup.users = [...this.editingGroup.users, ...this.selectedUsers];

    this.unaddedUsers = this.unaddedUsers.filter((user) => !this.selectedUsers.includes(user));

    this.selectedUsers = [];
    this.selectedAddedUsers = [];
  }

  addAllUsers() {
    this.editingGroup.users = [...this.editingGroup.users, ...this.unaddedUsers];
    this.unaddedUsers = [];

    this.selectedUsers = [];
    this.selectedAddedUsers = [];
  }

  removeAllUsers() {
    this.unaddedUsers = [...this.unaddedUsers, ...this.editingGroup.users];
    this.editingGroup.users = [];

    this.selectedUsers = [];
    this.selectedAddedUsers = [];
  }

  removeUsers() {
    this.unaddedUsers = [...this.unaddedUsers, ...this.selectedAddedUsers];

    this.editingGroup.users = this.editingGroup.users.filter(
      (user) => !this.selectedAddedUsers.includes(user),
    );

    this.selectedUsers = [];
    this.selectedAddedUsers = [];
  }

  selectMarkingDef(markDef: GroupMarking, markDefs: GroupMarking[]) {
    if (markDefs.includes(markDef)) {
      markDefs = markDefs.filter((mdef) => mdef !== markDef);
    } else {
      markDefs.push(markDef);
    }
  }

  addMarkingDefs() {
    this.editingGroup.markings = [...this.editingGroup.markings, ...this.selectedMarkingDefs];

    this.unaddedMarkingDefs = this.unaddedMarkingDefs.filter(
      (mdef) => !this.selectedMarkingDefs.includes(mdef),
    );

    this.selectedMarkingDefs = [];
    this.selectedAddedMarkingDefs = [];
  }

  addAllMarkingDefs() {
    this.editingGroup.markings = [...this.editingGroup.markings, ...this.unaddedMarkingDefs];
    this.unaddedMarkingDefs = [];

    this.selectedMarkingDefs = [];
    this.selectedAddedMarkingDefs = [];
  }

  removeAllMarkingDefs() {
    this.unaddedMarkingDefs = [...this.unaddedMarkingDefs, ...this.editingGroup.markings];
    this.editingGroup.markings = [];

    this.selectedMarkingDefs = [];
    this.selectedAddedMarkingDefs = [];
  }

  removeMarkingDefs() {
    this.unaddedMarkingDefs = [...this.unaddedMarkingDefs, ...this.selectedAddedMarkingDefs];

    this.editingGroup.markings = this.editingGroup.markings.filter(
      (mdef) => !this.selectedAddedMarkingDefs.includes(mdef),
    );

    this.selectedMarkingDefs = [];
    this.selectedAddedMarkingDefs = [];
  }

  enableSave() {
    if (!this.editingGroup.name) return false;

    return true;
  }

  getDisplayCui(markingDef: GroupMarking) {
    if (typeof markingDef === "string") {
      return markingDef;
    }

    return this.stixService.getCuiDisplay(
      markingDef.extensions["extension-definition--dff17fb3-edcb-4f99-ad1b-4b751c95738a"],
      markingDef.id,
    );
  }

  getDisplayUser(user: GroupUser) {
    if (typeof user === "string") return user;

    return user.user;
  }

  async saveGroup(): Promise<boolean> {
    try {
      const body = {
        name: this.editingGroup.name,
        users: this.editingGroup.users.map((user) => (typeof user === "string" ? user : user.user)),
        markings: this.editingGroup.markings.map((marking) =>
          typeof marking === "string" ? marking : marking.id,
        ),
      };
      await firstValueFrom(
        this.httpClient.post<unknown>(`${this.stixService.getBaseURLs().baseAdminURL}group`, body, {
          headers: this.taxiiHttpHeaders,
        }),
      );
      this.announcementService.show(
        `Successfully ${this.editing ? "saved" : "created"} group`,
        `Group ${body.name} has been ${this.editing ? "saved" : "created"}`,
        "success",
        false,
      );
      await this.prevPage();
      return true;
    } catch (error) {
      this.announcementService.show(
        `Could not ${this.editing ? "save" : "create"} group`,
        toApiError(error).message,
        "error",
        false,
      );
      return false;
    }
  }

  async deleteGroup(): Promise<boolean> {
    try {
      const name = this.editingGroup.name;
      await firstValueFrom(
        this.httpClient.delete<unknown>(
          `${this.stixService.getBaseURLs().baseAdminURL}group/${encodeURIComponent(name)}`,
          { headers: this.taxiiHttpHeaders },
        ),
      );
      this.announcementService.show(
        "Successfully deleted group",
        `Group ${name} has been deleted`,
        "success",
        false,
      );
      await this.prevPage();
      return true;
    } catch (error) {
      this.announcementService.show(
        "Could not delete group",
        toApiError(error).message,
        "error",
        false,
      );
      return false;
    }
  }
}
