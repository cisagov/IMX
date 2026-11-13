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

/** The CUI extension of a marking definition. */
type CuiMarking = {
  control?: unknown;
  categories?: string[];
  subcategories?: string[];
  disseminations?: string[];
};
/** A marking definition that carries CUI. */
type Marking = { id: string; extensions: Record<string, CuiMarking> };
/** A group member: the username as the TAXII server stores it, or the user picked from the list. */
type GroupUser = string | AdminUser;
/**
 * A group's marking: the marking definition id as the TAXII server stores it, or the marking
 * picked from the list.
 */
type GroupMarking = string | Marking;

/** A marking group as this page lists and edits it. */
type Group = {
  name: string;
  markings: GroupMarking[];
  users: GroupUser[];
};

/**
 * The Marking Based roles page.
 *
 * It first asks where CUI marking definitions are published: an API root and a collection. Once
 * that is saved, it lists the marking groups and lets an admin create, edit and delete them. A
 * marking group is a named set of users and CUI marking definitions.
 */
@Component({
  selector: "app-admin-marking-group",
  templateUrl: "./admin-marking-group.component.html",
  styleUrls: ["./admin-marking-group.component.css", "../shared/styles/admin.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AdminMarkingGroupComponent implements OnInit {
  protected readonly faExclamationTriangle = faExclamationTriangle;
  protected readonly faCheck = faCheck;
  protected readonly faPlus = faPlus;

  /** Fragment of the API root CUI marking definitions are published to. */
  protected api = "";
  /** The collection CUI marking definitions are published to. */
  protected collection: AdminCollection | null = null;

  /** Fragments of the API roots to choose a destination from. */
  protected apiRoots: string[] = [];
  /** Each API root's collections, by fragment. */
  protected collections = new Map<string, AdminCollection[]>();

  /** True once a destination is saved. The groups are only shown then. */
  protected enabled = false;

  protected loading = false;
  protected saving = false;

  protected groups: Group[] = [];

  /** Which view is shown: 1 lists the groups, 2 edits one. */
  protected page = 1;

  /** True when the editor is changing an existing group, false when it is creating one. */
  protected editing = false;
  /** The group open in the editor. */
  protected editingGroup: Group = { name: "", markings: [], users: [] };

  /** Token for the next page of marking definitions, or null when there are no more. */
  protected nextMarkingDef: string | null = null;
  /** The CUI marking definitions loaded so far from the destination collection. */
  protected markingDefinitions: Marking[] = [];
  /** The TAXII and SSO users a group can hold. */
  protected users: GroupUser[] = [];

  private unfilteredUnaddedMarkingDefs: GroupMarking[] = [];
  private unfilteredUnaddedUsers: GroupUser[] = [];

  private unfilteredAddedMarkingDefs: GroupMarking[] = [];
  private unfilteredAddedUsers: GroupUser[] = [];

  /** Markings that are not in the group being edited. */
  protected unaddedMarkingDefs: GroupMarking[] = [];
  /** Users who are not in the group being edited. */
  protected unaddedUsers: GroupUser[] = [];

  /** Markings highlighted in the available list, waiting to be added. */
  protected selectedMarkingDefs: GroupMarking[] = [];
  /** Users highlighted in the available list, waiting to be added. */
  protected selectedUsers: GroupUser[] = [];

  /** Users highlighted in the group's own list, waiting to be removed. */
  protected selectedAddedUsers: GroupUser[] = [];
  /** Markings highlighted in the group's own list, waiting to be removed. */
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

  /**
   * Loads the API roots and the saved destination. When there is one, also loads the groups, the
   * users and the first page of CUI markings.
   */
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

  /**
   * Clears the collection when another API root is picked, since it belonged to the previous one.
   */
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

  /** Reloads the marking groups. Resolves with whether that worked. */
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

  /**
   * Loads the users a group can hold, from the TAXII server and the OIDC provider. Resolves with
   * whether that worked.
   */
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

  /**
   * One page of CUI marking definitions from the destination collection. The token for the page
   * after it is kept in `nextMarkingDef`.
   *
   * @param next Token of the page to load. Without one, the first page is loaded.
   */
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

  /**
   * Loads the next page of CUI markings and adds the ones the group lacks to the available list.
   */
  protected async getNextMarkingDef() {
    const markDefs = await this.getCUI(this.nextMarkingDef);

    this.markingDefinitions = [...this.markingDefinitions, ...markDefs];
    this.unaddedMarkingDefs = this.markingDefinitions.filter(
      (md) => !this.editingGroup.markings.includes(md.id),
    );
  }

  /**
   * Opens the group editor: on the group at `index` when editing, otherwise on a new, empty
   * group.
   */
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

  /** Returns to the group list and reloads it. */
  protected async prevPage() {
    await this.getGroups();
    this.page = 1;
    this.resetValues();
  }

  /** Empties the group editor. */
  private resetValues() {
    this.editingGroup = { name: "", markings: [], users: [] };
    this.editing = false;
  }

  /** Highlights a user in the available list, or removes the highlight. */
  protected selectUnaddedUser(user: GroupUser) {
    if (this.selectedUsers.includes(user)) {
      this.selectedUsers = this.selectedUsers.filter((usr) => usr !== user);
    } else {
      this.selectedUsers.push(user);
    }
  }

  /** Highlights a user in the group's own list, or removes the highlight. */
  protected selectAddedUser(user: GroupUser) {
    if (this.selectedAddedUsers.includes(user)) {
      this.selectedAddedUsers = this.selectedAddedUsers.filter((usr) => usr !== user);
    } else {
      this.selectedAddedUsers.push(user);
    }
  }

  /** Highlights a marking in the available list, or removes the highlight. */
  protected selectUnaddedMarkingDef(markingDef: GroupMarking) {
    if (this.selectedMarkingDefs.includes(markingDef)) {
      this.selectedMarkingDefs = this.selectedMarkingDefs.filter((mdef) => mdef !== markingDef);
    } else {
      this.selectedMarkingDefs.push(markingDef);
    }
  }

  /** Highlights a marking in the group's own list, or removes the highlight. */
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

  /** Moves the highlighted users into the group. */
  protected addUsers() {
    this.editingGroup.users = [...this.editingGroup.users, ...this.selectedUsers];

    this.unaddedUsers = this.unaddedUsers.filter((user) => !this.selectedUsers.includes(user));

    this.selectedUsers = [];
    this.selectedAddedUsers = [];
  }

  /** Moves every available user into the group. */
  protected addAllUsers() {
    this.editingGroup.users = [...this.editingGroup.users, ...this.unaddedUsers];
    this.unaddedUsers = [];

    this.selectedUsers = [];
    this.selectedAddedUsers = [];
  }

  /** Takes every user out of the group. */
  protected removeAllUsers() {
    this.unaddedUsers = [...this.unaddedUsers, ...this.editingGroup.users];
    this.editingGroup.users = [];

    this.selectedUsers = [];
    this.selectedAddedUsers = [];
  }

  /** Takes the highlighted users out of the group. */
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

  /** Moves the highlighted markings into the group. */
  protected addMarkingDefs() {
    this.editingGroup.markings = [...this.editingGroup.markings, ...this.selectedMarkingDefs];

    this.unaddedMarkingDefs = this.unaddedMarkingDefs.filter(
      (mdef) => !this.selectedMarkingDefs.includes(mdef),
    );

    this.selectedMarkingDefs = [];
    this.selectedAddedMarkingDefs = [];
  }

  /** Moves every available marking into the group. */
  protected addAllMarkingDefs() {
    this.editingGroup.markings = [...this.editingGroup.markings, ...this.unaddedMarkingDefs];
    this.unaddedMarkingDefs = [];

    this.selectedMarkingDefs = [];
    this.selectedAddedMarkingDefs = [];
  }

  /** Takes every marking out of the group. */
  protected removeAllMarkingDefs() {
    this.unaddedMarkingDefs = [...this.unaddedMarkingDefs, ...this.editingGroup.markings];
    this.editingGroup.markings = [];

    this.selectedMarkingDefs = [];
    this.selectedAddedMarkingDefs = [];
  }

  /** Takes the highlighted markings out of the group. */
  protected removeMarkingDefs() {
    this.unaddedMarkingDefs = [...this.unaddedMarkingDefs, ...this.selectedAddedMarkingDefs];

    this.editingGroup.markings = this.editingGroup.markings.filter(
      (mdef) => !this.selectedAddedMarkingDefs.includes(mdef),
    );

    this.selectedMarkingDefs = [];
    this.selectedAddedMarkingDefs = [];
  }

  /** A group can be saved once it has a name. */
  protected enableSave() {
    if (!this.editingGroup.name) return false;

    return true;
  }

  /** The text shown for a marking: its CUI banner, or the id when only the id is known. */
  protected getDisplayCui(markingDef: GroupMarking) {
    if (typeof markingDef === "string") {
      return markingDef;
    }

    return this.stixService.getCuiDisplay(
      markingDef.extensions["extension-definition--dff17fb3-edcb-4f99-ad1b-4b751c95738a"],
      markingDef.id,
    );
  }

  /** The username shown for a group member. */
  protected getDisplayUser(user: GroupUser) {
    if (typeof user === "string") return user;

    return user.user;
  }

  /** Saves the group and returns to the list. Resolves with whether it was saved. */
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

  /**
   * Deletes the group open in the editor and returns to the list. Resolves with whether it was
   * deleted.
   */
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
