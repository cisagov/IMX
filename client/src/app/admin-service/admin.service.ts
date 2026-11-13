import { Injectable } from "@angular/core";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { EnvService } from "../env-service/env.service";
import type {
  AdminCollection,
  AdminGroup,
  AdminRoot,
  AdminUser,
  ClientJob,
  ClientJobConfig,
  ClientJobSnapshot,
  CollectionRoles,
  CollectionUpdateType,
  CuiDestination,
  DocWriteResult,
  IndexDeleteResult,
  Pkcs12UserPayload,
  RoleDetails,
  SavedUser,
  SsoRoleCreated,
  SsoRoleDeleted,
  TaxiiEnvelope,
} from "../types/admin";
import type { SearchHit } from "../types/api";
import { TaxiiService } from "@app/taxii-service/taxii.service";

/** A user as the TAXII server lists it, before `roles` and `authType` are filled in. */
type TaxiiUserRecord = Omit<AdminUser, "roles"> & { roles?: string[] | null };

/** A user as the OIDC provider lists it. */
interface SsoUserRecord {
  id: string;
  username: string;
  roles?: string[] | null;
}

/**
 * Calls the IMX server's admin endpoints. Most of them act on the TAXII server selected in
 * `TaxiiService`, and resolve with that server's answer as is. Where the shape of that answer is
 * not known to IMX, the method resolves with `unknown`.
 *
 * Unless a method says otherwise, it rejects with the `HttpErrorResponse` when the request fails.
 */
@Injectable({ providedIn: "root" })
export class AdminService {
  /** The user open in the user editor: null when it is closed, an empty object for a new user. */
  currentUser: Partial<AdminUser> | null = null;

  constructor(
    private readonly httpClient: HttpClient,
    private readonly envService: EnvService,
    private readonly taxiiService: TaxiiService,
  ) {}

  /**
   * Users on the TAXII server. Each one is marked "Cert" when its name is a certificate subject
   * (starts with "CN="), otherwise "Basic".
   */
  public async getTaxiiUsers(): Promise<AdminUser[]> {
    await this.envService.checkAuth("/admin");
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/users`;

      this.httpClient.get<TaxiiUserRecord[]>(url, options).subscribe({
        next: (users) => {
          const arr = Array.isArray(users)
            ? users.map((user) => ({
                ...user,
                roles: user.roles ?? [],
                authType: user.user?.startsWith("CN=") ? "Cert" : "Basic",
              }))
            : [];

          return resolve(arr);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Users from the OIDC provider, marked "SSO". Resolves with an empty list when the provider
   * cannot be read; it never rejects.
   */
  public async getSSOUsers(): Promise<AdminUser[]> {
    await this.envService.checkAuth("/admin");
    return new Promise((resolve) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/sso-users`;

      this.httpClient.get<SsoUserRecord[] | null>(url, options).subscribe({
        next: (result) => {
          return resolve(
            (result ?? []).map((user) => ({
              id: user.id,
              user: user.username,
              roles: user.roles ?? [],
              authType: "SSO",
            })),
          );
        },
        error: (err: HttpErrorResponse) => {
          console.info(err);
          return resolve([]);
        },
      });
    });
  }

  /**
   * Adds a role to the OIDC provider as a realm role. Resolves without creating anything when
   * the server is not using an OIDC provider that supports it, or when the role already exists.
   */
  public postSsoRole(role: string): Promise<SsoRoleCreated> {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/sso-role`;

      this.httpClient.post<SsoRoleCreated>(url, { role: role }, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Deletes a role's realm role from the OIDC provider, which also removes it from every user
   * who had it. Resolves without deleting anything when the server is not using an OIDC provider
   * that supports it, or when the provider has no such role.
   */
  public deleteSsoRole(role: string): Promise<SsoRoleDeleted> {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions({ role: role });
      const url = `${this.envService.imxServerUrl}/admin/sso-role`;

      this.httpClient.delete<SsoRoleDeleted>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Realm roles from the OIDC provider. Resolves with an empty list when the server has no
   * OIDC provider that supports it, or when the provider cannot be read.
   */
  public getSSORoles(): Promise<string[]> {
    return new Promise((resolve) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/sso-roles`;

      this.httpClient.get<string[]>(url, options).subscribe({
        next: (roles) => {
          return resolve(Array.isArray(roles) ? roles : []);
        },
        error: (err: HttpErrorResponse) => {
          console.info(err);
          return resolve([]);
        },
      });
    });
  }

  /** Every role known to the TAXII server or the OIDC provider, without duplicates, A to Z. */
  public async getAllRoles(): Promise<string[]> {
    const [taxiiRoles, ssoRoles] = await Promise.all([this.getAdminRoles(), this.getSSORoles()]);
    const roles = new Set([...(taxiiRoles ?? []), ...ssoRoles]);
    return [...roles].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }

  /**
   * TAXII server users followed by OIDC provider users. Rejects when the TAXII server's users
   * cannot be read; an unreadable OIDC provider only leaves its users out.
   */
  public async getAllUsers(): Promise<AdminUser[]> {
    const [taxiiUsers, keycloakUsers] = await Promise.all([
      this.getTaxiiUsers(),
      this.getSSOUsers(),
    ]);
    return [...taxiiUsers, ...keycloakUsers];
  }

  /** Opens the user editor on a new, empty user. */
  public addUser(): void {
    this.currentUser = {};
  }

  /** Opens the user editor on an existing user. */
  public editUser(user: AdminUser): void {
    this.currentUser = user;
  }

  /**
   * One page of the marking definitions in a TAXII collection, up to 64 at a time. The page
   * holds every marking definition, not only CUI ones.
   *
   * @param fragment API root the collection belongs to.
   * @param collection Collection id.
   * @param token Appended to the TAXII query as is: `&next=<encoded token>` for a later page, or
   *   an empty string for the first.
   */
  public getCui(fragment: string, collection: string, token: string): Promise<TaxiiEnvelope> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        fragment: fragment,
        collection: collection,
        token: token,
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/cui`;

      this.httpClient.get<TaxiiEnvelope>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * The saved destination for CUI marking definitions, as stored on the IMX server. The list
   * holds one entry, or is empty when no destination has been saved.
   */
  public getCuiServer(): Promise<SearchHit<CuiDestination>[]> {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/cui/cui`;

      this.httpClient.get<SearchHit<CuiDestination>[]>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Saves the API root and collection that CUI marking definitions are published to, replacing
   * the destination saved before. Only one is kept.
   *
   * @param api API root fragment.
   */
  public postCuiServer(api: string, collection: AdminCollection): Promise<DocWriteResult> {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/cui/cui`;

      const body = {
        api: api,
        collection: collection,
      };

      this.httpClient.post<DocWriteResult>(url, body, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Deletes every saved CUI destination from the IMX server. */
  public deleteCuiServer(): Promise<IndexDeleteResult> {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/cui/cui`;

      this.httpClient.delete<IndexDeleteResult>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Saves a marking group on the TAXII server. Used both to create a group and to edit one. */
  public postGroup(body: AdminGroup): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        payload: body,
      };

      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/group`;

      this.httpClient.post<unknown>(url, payload, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Names of the validation checks that are relaxed ("lenient") for an API root or for one of
   * its collections.
   *
   * @param fragment API root.
   * @param collection Collection id, or an empty string for the API root's own setting.
   */
  public getLenients(fragment: string, collection: string): Promise<string[]> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        fragment: fragment,
        collection: collection ? collection : "",
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/lenients`;

      this.httpClient.get<string[]>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Saves the list of relaxed validation checks for an API root or for one of its collections.
   *
   * @param fragment API root.
   * @param collection Collection id, or an empty string for the API root's own setting.
   * @param validation Names of the checks to relax.
   */
  public postLenients(
    fragment: string,
    collection: string,
    validation: (string | undefined)[],
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        fragment: fragment,
        collection: collection ? collection : "",
        validations: validation,
      };

      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/lenients`;

      this.httpClient.post<unknown>(url, payload, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * A role's read and write permissions on the TAXII server. Rejects with a 404 for a role that
   * exists only in the OIDC provider.
   */
  public getAdminRole(role: string): Promise<RoleDetails> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        role: role,
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/role`;

      this.httpClient.get<RoleDetails>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Roles known to the TAXII server only. Most callers want `getAllRoles`. */
  public getAdminRoles(): Promise<string[]> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/roles`;

      this.httpClient.get<string[]>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Every marking group on the TAXII server. */
  public getAdminGroups(): Promise<AdminGroup[]> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/groups`;

      this.httpClient.get<AdminGroup[]>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Every API root on the TAXII server, with the roles that may read and write its collections. */
  public getAdminApiRoots(): Promise<AdminRoot[]> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/api-roots`;

      this.httpClient.get<AdminRoot[]>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Every collection on the server, including ones not assigned to any API root. */
  public getAdminCollections(): Promise<AdminCollection[]> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/collections`;

      this.httpClient.get<AdminCollection[]>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Saves an API root on the TAXII server, including the roles that may read and write each of
   * its collections.
   *
   * @param create True to add a new API root, false to update the one with the same fragment.
   */
  public postApiRoot(apiRoot: AdminRoot, create: boolean): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/api-root`;
      const payload = {
        apiRoot: apiRoot,
        target: this.taxiiService.selectedTaxiiServer,
        create: create,
      };

      this.httpClient.post<unknown>(url, payload, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Sets the alias of an API root. */
  public updateApiRootAlias(fragment: string, alias: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        fragment: fragment,
        payload: {
          alias: alias,
        },
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/api-root-alias`;

      this.httpClient.post<unknown>(url, payload, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Assigns a collection to an API root, with the roles that may read and write it there.
   *
   * @param fragment API root.
   */
  public updateApiRootRW(fragment: string, payload: CollectionRoles): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const body = {
        target: this.taxiiService.selectedTaxiiServer,
        fragment: fragment,
        payload: payload,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/api-root-rw`;

      this.httpClient.post<unknown>(url, body, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Changes one part of a collection on the TAXII server.
   *
   * @param collection Collection id.
   * @param body The new value: text for an alias, title or description, a list for media types,
   *   true or false for read and write access.
   * @param type Which part of the collection `body` replaces.
   */
  public updateCollection(
    collection: string,
    body: string | string[] | boolean | undefined,
    type: CollectionUpdateType,
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        collection: collection,
        type: type,
        payload: body,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/update-collection`;

      this.httpClient.post<unknown>(url, payload, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Deletes an API root from the TAXII server. */
  public deleteApiRoot(fragment: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        fragment: fragment,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/api-root`;

      this.httpClient.delete<unknown>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Saves a collection on the TAXII server.
   *
   * @param create True to add a new collection, false to update the one with the same id.
   */
  public postCollection(collection: AdminCollection, create: boolean): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/collection`;
      const payload = {
        collection: collection,
        target: this.taxiiService.selectedTaxiiServer,
        create: create,
      };

      this.httpClient.post<unknown>(url, payload, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Deletes a collection from the TAXII server by id. */
  public deleteCollection(id: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        id: id,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/collection`;

      this.httpClient.delete<unknown>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Deletes a marking group from the TAXII server by name. */
  public deleteGroup(group: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        group: group,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/group`;

      this.httpClient.delete<unknown>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Creates a TAXII server user from an uploaded certificate. */
  public postPkcs12(user: Pkcs12UserPayload): Promise<SavedUser> {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        payload: user,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/pkcs12`;

      this.httpClient.post<SavedUser>(url, payload, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Saves a user on the TAXII server.
   *
   * @param create True to add a new user, false to update the one with the same name.
   */
  public postUser(user: AdminUser, create: boolean): Promise<SavedUser> {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        payload: user,
        create: create,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/user`;

      this.httpClient.post<SavedUser>(url, payload, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Deletes a user from the TAXII server by name. */
  public deleteUser(user: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        user: user,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/user`;

      this.httpClient.delete<unknown>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Deletes a role from the TAXII server. Rejects with a 404 for a role that exists only in the
   * OIDC provider; use `deleteSsoRole` for that side.
   */
  public deleteRole(role: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        role: role,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/role`;

      this.httpClient.delete<unknown>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Every TAXII sync job on the TAXII server. */
  public getClientJobs(): Promise<ClientJob[]> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/client-jobs`;

      this.httpClient.get<ClientJob[]>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Creates a TAXII sync job. Its time window is set separately with `postClientJobSnapshot`. */
  public postClientJob(config: ClientJobConfig): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        payload: config,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/client-job`;

      this.httpClient.post<unknown>(url, payload, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Sets the time window a TAXII sync job works through.
   *
   * @param job The job's `remote.uuid`.
   */
  public postClientJobSnapshot(job: string, snapshot: ClientJobSnapshot): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        job: job,
        payload: snapshot,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/client-job/snapshot`;

      this.httpClient.post<unknown>(url, payload, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /**
   * Deletes a TAXII sync job.
   *
   * @param job The job's `remote.uuid`.
   */
  public deleteClientJob(job: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        job: job,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/client-job`;

      this.httpClient.delete<unknown>(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err: HttpErrorResponse) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  /** Shared hook for failed requests. Does nothing yet. */
  private processError(_err: HttpErrorResponse): void {
    //TODO
  }
}
