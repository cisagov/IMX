import { Injectable } from "@angular/core";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import { EnvService } from "../env-service/env.service";
import { StixService } from "../stix-service.service";
import type { AdminUser } from "../types/admin";

@Injectable({ providedIn: "root" })
export class AdminService {
  currentUser: Partial<AdminUser> | null = null;

  constructor(
    private readonly httpClient: HttpClient,
    private readonly stixService: StixService,
    private readonly envService: EnvService,
  ) {}

  async getTaxiiUsers(): Promise<AdminUser[]> {
    await this.envService.checkAuth("/admin");
    const headers = new HttpHeaders()
      .set("Accept", "application/taxii+json;version=2.1")
      .set("Content-Type", "application/taxii+json;version=2.1");
    const url = `${this.stixService.getBaseURLs().baseAdminURL}users`;
    const users = await firstValueFrom(this.httpClient.get<AdminUser[]>(url, { headers }));
    return Array.isArray(users)
      ? users.map((user) => ({
          ...user,
          roles: user.roles ?? [],
          authType: user.user?.startsWith("CN=") ? "Cert" : "Basic",
        }))
      : [];
  }

  async getUsers(): Promise<AdminUser[]> {
    await this.envService.checkAuth("/admin");
    const headers = new HttpHeaders()
      .set("Accept", "application/json")
      .set("Content-Type", "application/json");
    try {
      const result = await firstValueFrom(
        this.httpClient.get<{ data?: AdminUser[] }>(`${this.envService.imxServerUrl}/sso-users`, {
          headers,
        }),
      );
      return (result.data ?? []).map((user) => ({
        ...user,
        roles: user.roles ?? [],
        authType: "SSO",
      }));
    } catch {
      return [];
    }
  }

  async getAllUsers(): Promise<AdminUser[]> {
    const [taxiiUsers, keycloakUsers] = await Promise.all([this.getTaxiiUsers(), this.getUsers()]);
    return [...taxiiUsers, ...keycloakUsers];
  }

  addUser() {
    this.currentUser = {};
  }

  editUser(user: AdminUser) {
    this.currentUser = user;
  }
}
