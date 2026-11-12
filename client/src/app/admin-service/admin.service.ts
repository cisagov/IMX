import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { EnvService } from "../env-service/env.service";
import type { AdminCollection, AdminUser } from "../types/admin";
import { TaxiiService } from "@app/taxii-service/taxii.service";

@Injectable({ providedIn: "root" })
export class AdminService {
  currentUser: Partial<AdminUser> | null = null;

  constructor(
    private readonly httpClient: HttpClient,
    private readonly envService: EnvService,
    private readonly taxiiService: TaxiiService,
  ) {}

  public async getTaxiiUsers(): Promise<AdminUser[]> {
    await this.envService.checkAuth("/admin");
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/users`;

      this.httpClient.get(url, options).subscribe({
        next: (users: any) => {
          const arr = Array.isArray(users)
            ? users.map((user) => ({
                ...user,
                roles: user.roles ?? [],
                authType: user.user?.startsWith("CN=") ? "Cert" : "Basic",
              }))
            : [];

          return resolve(arr);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public async getSSOUsers(): Promise<AdminUser[]> {
    await this.envService.checkAuth("/admin");
    return new Promise((resolve) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/sso-users`;

      this.httpClient.get(url, options).subscribe({
        next: (result: any) => {
          return resolve(
            (result ?? []).map((user: any) => ({
              id: user.id,
              user: user.username,
              roles: user.roles ?? [],
              authType: "SSO",
            })),
          );
        },
        error: (err: any) => {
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
  public postSsoRole(role: string) {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/sso-role`;

      this.httpClient.post(url, { role: role }, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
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
  public deleteSsoRole(role: string) {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions({ role: role });
      const url = `${this.envService.imxServerUrl}/admin/sso-role`;

      this.httpClient.delete(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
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

      this.httpClient.get(url, options).subscribe({
        next: (roles: any) => {
          return resolve(Array.isArray(roles) ? roles : []);
        },
        error: (err: any) => {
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

  public async getAllUsers(): Promise<AdminUser[]> {
    const [taxiiUsers, keycloakUsers] = await Promise.all([
      this.getTaxiiUsers(),
      this.getSSOUsers(),
    ]);
    return [...taxiiUsers, ...keycloakUsers];
  }

  public addUser() {
    this.currentUser = {};
  }

  public editUser(user: AdminUser) {
    this.currentUser = user;
  }

  public getCui(fragment: string, collection: string, token: string) {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        fragment: fragment,
        collection: collection,
        token: token,
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/cui`;

      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public getCuiServer() {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/cui/cui`;

      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public postCuiServer(api: string, collection: any) {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/cui/cui`;

      const body = {
        api: api,
        collection: collection,
      };

      this.httpClient.post(url, body, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public deleteCuiServer() {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/cui/cui`;

      this.httpClient.delete(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public postGroup(body: any) {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        payload: body,
      };

      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/group`;

      this.httpClient.post(url, payload, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public getLenients(fragment: string, collection: string) {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        fragment: fragment,
        collection: collection ? collection : "",
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/lenients`;

      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public postLenients(fragment: string, collection: string, validation: any) {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        fragment: fragment,
        collection: collection ? collection : "",
        validations: validation,
      };

      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/lenients`;

      this.httpClient.post(url, payload, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public getAdminRole(role: string) {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        role: role,
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/role`;

      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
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

      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public getAdminGroups(): any {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/groups`;

      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public getAdminApiRoots(): any {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
      };

      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/api-roots`;

      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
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

      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public getCertUser(user: string) {
    return new Promise((resolve, reject) => {
      const params = {
        user: user,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/cert/user`;

      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public postApiRoot(apiRoot: any, create: boolean) {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/api-root`;
      const payload = {
        apiRoot: apiRoot,
        target: this.taxiiService.selectedTaxiiServer,
        create: create,
      };

      this.httpClient.post(url, payload, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public updateApiRootAlias(fragment: string, alias: string) {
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

      this.httpClient.post(url, payload, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public updateApiRootRW(fragment: string, payload: any) {
    return new Promise((resolve, reject) => {
      const body = {
        target: this.taxiiService.selectedTaxiiServer,
        fragment: fragment,
        payload: payload,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/api-root-rw`;

      this.httpClient.post(url, body, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public postCertUser(user: any) {
    return new Promise((resolve, reject) => {
      const payload = {
        user: user,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/cert/user`;

      this.httpClient.post(url, payload, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public updateCollection(collection: string, body: any, type: string) {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        collection: collection,
        type: type,
        payload: body,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/update-collection`;

      this.httpClient.post(url, payload, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public deleteApiRoot(fragment: string) {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        fragment: fragment,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/api-root`;

      this.httpClient.delete(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public postCollection(collection: any, create: boolean) {
    return new Promise((resolve, reject) => {
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/collection`;
      const payload = {
        collection: collection,
        target: this.taxiiService.selectedTaxiiServer,
        create: create,
      };

      this.httpClient.post(url, payload, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public deleteCollection(id: string) {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        id: id,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/collection`;

      this.httpClient.delete(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public deleteGroup(group: string) {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        group: group,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/group`;

      this.httpClient.delete(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public postPkcs12(user: any) {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        payload: user,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/pkcs12`;

      this.httpClient.post(url, payload, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public postUser(user: any, create: boolean) {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        payload: user,
        create: create,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/user`;

      this.httpClient.post(url, payload, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public deleteUser(user: string) {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        user: user,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/user`;

      this.httpClient.delete(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public deleteCertUser(user: string) {
    return new Promise((resolve, reject) => {
      const params = {
        user: user,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/cert/user`;

      this.httpClient.delete(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public deleteRole(role: string) {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        role: role,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/role`;

      this.httpClient.delete(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public getClientJobs(): Promise<any[]> {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/client-jobs`;

      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public postClientJob(config: object) {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        payload: config,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/client-job`;

      this.httpClient.post(url, payload, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public postClientJobSnapshot(job: string, snapshot: object) {
    return new Promise((resolve, reject) => {
      const payload = {
        target: this.taxiiService.selectedTaxiiServer,
        job: job,
        payload: snapshot,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/admin/client-job/snapshot`;

      this.httpClient.post(url, payload, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public deleteClientJob(job: string) {
    return new Promise((resolve, reject) => {
      const params = {
        target: this.taxiiService.selectedTaxiiServer,
        job: job,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/admin/client-job`;

      this.httpClient.delete(url, options).subscribe({
        next: (res: any) => {
          return resolve(res);
        },
        error: (err: any) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  private processError(err: any): void {
    //TODO
    return err;
  }
}
