import { toApiError } from "../types/api";
import { AdminCollection, AdminRoot, AdminUser } from "../types/admin";
import type { StixObject } from "../types/stix";
import { collectionsInRoot } from "../shared/utils/admin.utils";
import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { EnvService } from "../env-service/env.service";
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
  protected readonly faExclamationTriangle = faExclamationTriangle;
  protected readonly faCheck = faCheck;
  protected readonly faPlus = faPlus;

  protected api = "";
  protected collection: AdminCollection | null = null;

  protected apiRoots: string[] = [];
  protected collections = new Map<string, AdminCollection[]>();

  protected enabled = false;

  protected loading = false;
  protected saving = false;

  protected groups: Group[] = [];

  protected page = 1;

  protected editing = false;
  protected editingGroup: Group = { name: "", markings: [], users: [] };

  protected nextMarkingDef: string | null = null;
  protected markingDefinitions: Marking[] = [];
  protected users: GroupUser[] = [];

  private unfilteredUnaddedMarkingDefs: GroupMarking[] = [];
  private unfilteredUnaddedUsers: GroupUser[] = [];

  private unfilteredAddedMarkingDefs: GroupMarking[] = [];
  private unfilteredAddedUsers: GroupUser[] = [];

  protected unaddedMarkingDefs: GroupMarking[] = [];
  protected unaddedUsers: GroupUser[] = [];

  protected selectedMarkingDefs: GroupMarking[] = [];
  protected selectedUsers: GroupUser[] = [];

  protected selectedAddedUsers: GroupUser[] = [];
  protected selectedAddedMarkingDefs: GroupMarking[] = [];

  constructor(
    private readonly envService: EnvService,
    protected readonly stixService: StixService,
    private readonly announcementService: AnnouncementService,
    private readonly adminService: AdminService,
  ) {}

  public ngOnInit() {
    this.initialize();
  }

  private async initialize() {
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
  private async getDestinationRootCollection() {
    try {
      const result = await this.adminService.getCuiServer();
      const destination = result?.[0]?._source;

      if (destination?.api && destination?.collection) {
        const collectionId = destination.collection.id;
        const foundCollection = this.collections
          .get(destination.api)
          ?.find((coll) => coll.id == collectionId);

        if (this.apiRoots?.includes(destination.api) && foundCollection) {
          this.api = destination.api;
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
  private async getApiRoots(): Promise<boolean> {
    try {
      const [roots, allCollections]: [AdminRoot[], AdminCollection[]] = await Promise.all([
        this.adminService.getAdminApiRoots(),
        this.adminService.getAdminCollections(),
      ]);

      this.apiRoots = roots.map((root) => root.fragment);
      this.collections = new Map(
        roots.map((root) => [root.fragment, collectionsInRoot(root, allCollections)]),
      );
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

  protected setApiRoot(_event: Event) {
    this.collection = null;
  }

  /**
   * Set API Root and Collection destination where CUI Marking Definition objects are stored.
   */
  protected async setApiCollectionDestination() {
    const collection = this.collection;
    if (!collection) return;

    await this.envService.checkAuth("/admin");
    this.loading = true;
    this.saving = true;

    this.adminService
      .postCuiServer(this.api, collection)
      .then(async () => {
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
      })
      .catch((error: unknown) => {
        const err = toApiError(error);
        this.announcementService.show(
          "Failed to assign API Root and Collection",
          `Something went wrong when trying to assign API Root and Collection for all future CUI marking-definition objects. Error: ${err.message ? err.message : JSON.stringify(err)}`,
          "error",
          false,
        );
        this.loading = false;
        this.saving = false;
      });
  }

  private async getGroups(): Promise<boolean> {
    try {
      const result: Group[] = await this.adminService.getAdminGroups();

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

  private async getUsers(): Promise<boolean> {
    try {
      await this.envService.checkAuth("/admin");
      const result: AdminUser[] = await this.adminService.getAllUsers();
      this.users = Array.isArray(result) ? result : [];
      const userSet = new Set(
        this.users.map((user) => (typeof user === "string" ? user : user.user)),
      );
      const users = await this.adminService.getSSOUsers();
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

  private async getCUI(next: string | null = null): Promise<Marking[]> {
    if (!this.collection) return [];
    try {
      await this.envService.checkAuth("/admin");

      const token = next ? `&next=${encodeURIComponent(next)}` : "";

      const result = await this.adminService.getCui(this.api, this.collection.id, token);

      this.nextMarkingDef = result.more && result.next ? result.next : null;
      return (result.objects ?? []).filter(
        (item): item is StixObject & Marking =>
          !!item.extensions?.["extension-definition--dff17fb3-edcb-4f99-ad1b-4b751c95738a"],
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

  protected async getNextMarkingDef() {
    const markDefs = await this.getCUI(this.nextMarkingDef);

    this.markingDefinitions = [...this.markingDefinitions, ...markDefs];
    this.unaddedMarkingDefs = this.markingDefinitions.filter(
      (md) => !this.editingGroup.markings.includes(md.id),
    );
  }

  protected async nextPage(editing = false, index: number | null = null) {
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

  protected async prevPage() {
    await this.getGroups();
    this.page = 1;
    this.resetValues();
  }

  private resetValues() {
    this.editingGroup = { name: "", markings: [], users: [] };
    this.editing = false;
  }

  protected selectUnaddedUser(user: GroupUser) {
    if (this.selectedUsers.includes(user)) {
      this.selectedUsers = this.selectedUsers.filter((usr) => usr !== user);
    } else {
      this.selectedUsers.push(user);
    }
  }

  protected selectAddedUser(user: GroupUser) {
    if (this.selectedAddedUsers.includes(user)) {
      this.selectedAddedUsers = this.selectedAddedUsers.filter((usr) => usr !== user);
    } else {
      this.selectedAddedUsers.push(user);
    }
  }

  protected selectUnaddedMarkingDef(markingDef: GroupMarking) {
    if (this.selectedMarkingDefs.includes(markingDef)) {
      this.selectedMarkingDefs = this.selectedMarkingDefs.filter((mdef) => mdef !== markingDef);
    } else {
      this.selectedMarkingDefs.push(markingDef);
    }
  }

  protected selectAddedMarkingDef(markingDef: GroupMarking) {
    if (this.selectedAddedMarkingDefs.includes(markingDef)) {
      this.selectedAddedMarkingDefs = this.selectedAddedMarkingDefs.filter(
        (mdef) => mdef !== markingDef,
      );
    } else {
      this.selectedAddedMarkingDefs.push(markingDef);
    }
  }

  protected selectUser(user: GroupUser, users: GroupUser[]) {
    if (users.includes(user)) {
      users = users.filter((usr) => usr !== user);
    } else {
      users.push(user);
    }
  }

  protected addUsers() {
    this.editingGroup.users = [...this.editingGroup.users, ...this.selectedUsers];

    this.unaddedUsers = this.unaddedUsers.filter((user) => !this.selectedUsers.includes(user));

    this.selectedUsers = [];
    this.selectedAddedUsers = [];
  }

  protected addAllUsers() {
    this.editingGroup.users = [...this.editingGroup.users, ...this.unaddedUsers];
    this.unaddedUsers = [];

    this.selectedUsers = [];
    this.selectedAddedUsers = [];
  }

  protected removeAllUsers() {
    this.unaddedUsers = [...this.unaddedUsers, ...this.editingGroup.users];
    this.editingGroup.users = [];

    this.selectedUsers = [];
    this.selectedAddedUsers = [];
  }

  protected removeUsers() {
    this.unaddedUsers = [...this.unaddedUsers, ...this.selectedAddedUsers];

    this.editingGroup.users = this.editingGroup.users.filter(
      (user) => !this.selectedAddedUsers.includes(user),
    );

    this.selectedUsers = [];
    this.selectedAddedUsers = [];
  }

  protected selectMarkingDef(markDef: GroupMarking, markDefs: GroupMarking[]) {
    if (markDefs.includes(markDef)) {
      markDefs = markDefs.filter((mdef) => mdef !== markDef);
    } else {
      markDefs.push(markDef);
    }
  }

  protected addMarkingDefs() {
    this.editingGroup.markings = [...this.editingGroup.markings, ...this.selectedMarkingDefs];

    this.unaddedMarkingDefs = this.unaddedMarkingDefs.filter(
      (mdef) => !this.selectedMarkingDefs.includes(mdef),
    );

    this.selectedMarkingDefs = [];
    this.selectedAddedMarkingDefs = [];
  }

  protected addAllMarkingDefs() {
    this.editingGroup.markings = [...this.editingGroup.markings, ...this.unaddedMarkingDefs];
    this.unaddedMarkingDefs = [];

    this.selectedMarkingDefs = [];
    this.selectedAddedMarkingDefs = [];
  }

  protected removeAllMarkingDefs() {
    this.unaddedMarkingDefs = [...this.unaddedMarkingDefs, ...this.editingGroup.markings];
    this.editingGroup.markings = [];

    this.selectedMarkingDefs = [];
    this.selectedAddedMarkingDefs = [];
  }

  protected removeMarkingDefs() {
    this.unaddedMarkingDefs = [...this.unaddedMarkingDefs, ...this.selectedAddedMarkingDefs];

    this.editingGroup.markings = this.editingGroup.markings.filter(
      (mdef) => !this.selectedAddedMarkingDefs.includes(mdef),
    );

    this.selectedMarkingDefs = [];
    this.selectedAddedMarkingDefs = [];
  }

  protected enableSave() {
    if (!this.editingGroup.name) return false;

    return true;
  }

  protected getDisplayCui(markingDef: GroupMarking) {
    if (typeof markingDef === "string") {
      return markingDef;
    }

    return this.stixService.getCuiDisplay(
      markingDef.extensions["extension-definition--dff17fb3-edcb-4f99-ad1b-4b751c95738a"],
      markingDef.id,
    );
  }

  protected getDisplayUser(user: GroupUser) {
    if (typeof user === "string") return user;

    return user.user;
  }

  protected async saveGroup(): Promise<boolean> {
    try {
      const body = {
        name: this.editingGroup.name,
        users: this.editingGroup.users.map((user) => (typeof user === "string" ? user : user.user)),
        markings: this.editingGroup.markings.map((marking) =>
          typeof marking === "string" ? marking : marking.id,
        ),
      };
      await this.adminService.postGroup(body);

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

  protected async deleteGroup(): Promise<boolean> {
    try {
      const name = this.editingGroup.name;
      await this.adminService.deleteGroup(encodeURIComponent(name));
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
