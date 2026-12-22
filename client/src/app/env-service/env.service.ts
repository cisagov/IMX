import { toApiError } from "../types/api";
import type { StixObject } from "../types/stix";
import { Injectable } from "@angular/core";
import { HttpClient, HttpHeaders, HttpParams } from "@angular/common/http";
import { environment } from "@env/environment";

export const initializeApp = (env: EnvService): (() => Promise<boolean>) => {
  return () => env.loadEnv();
};

export interface MarkdownChangelog {
  version: string;
  date: string;
  sections: { title: string; items: string[] }[];
}

@Injectable({
  providedIn: "root",
})
export class EnvService {
  // private vars

  private config: any = {};
  private user: any = {};
  private groupInfo: any = {};

  private userArr: any[] = [];

  private error: string = "";

  private changelog: MarkdownChangelog[] = [];

  private init: boolean = true;

  // readonly vars

  public readonly imxServerUrl: string;

  constructor(private readonly httpClient: HttpClient) {
    this.init = false;
    this.imxServerUrl = `${window.location.protocol}//${window.location.host}/api`;
  }

  // API Calls

  private fetchChangelog(): Promise<void> {
    return new Promise((resolve, reject) => {
      const url = "assets/CHANGELOG.md";
      this.httpClient.get(url, { responseType: "text" }).subscribe({
        next: (res) => {
          this.changelog = this.parseMD(res);
          resolve();
        },
        error: (err) => {
          reject(err);
        },
      });
    });
  }

  private async loadApiConfig(): Promise<void> {
    return new Promise((resolve, reject) => {
      const options = this.getImxServerHttpOptions(undefined);
      this.httpClient.get<Record<string, any>>(`${this.imxServerUrl}/config`, options).subscribe({
        next: (res) => {
          for (let field in res) {
            switch (field) {
              case "user":
                this.user = res[field];
                break;
              case "user_list":
                this.userArr = res[field];
                break;
              case "last_access":
                const tempDate = new Date(res[field]);
                this.config["last_access"] = tempDate.toString();
                break;
              default:
                this.config[field] = res[field];
            }
          }

          resolve();
        },
        error: (err) => {
          reject(err);
        },
      });
    });
  }

  private refreshUser(): Promise<void> {
    return new Promise((resolve, reject) => {
      const options = this.getImxServerHttpOptions(undefined);
      this.httpClient.get(`${this.imxServerUrl}/users/me`, options).subscribe({
        next: (res) => {
          if (this.didRolesChange(this.user, res)) this.logout();

          this.user = res;

          resolve();
        },
        error: (err) => {
          console.error(err);
          window.location.reload();
          reject(err);
        },
      });
    });
  }

  // Public Functions

  public async checkAuth(_path: string): Promise<boolean> {
    await this.refreshUser();
    return true;
  }

  public getChangelog(): MarkdownChangelog[] {
    return this.changelog;
  }

  public getConfig(field: "additionalIdentities"): StixObject[];
  public getConfig(field: string): any;
  public getConfig(field: string): any {
    return this.config[field] || undefined;
  }

  public getConfigArr(field: string, index: number): any {
    return this.config[field]?.[index] || undefined;
  }

  public getConfigObj(field: string, subField: string): any {
    return this.config[field]?.[subField] || undefined;
  }

  public getError(): string {
    return this.error || "";
  }

  public getGroupInfo(): any {
    return this.groupInfo || {};
  }

  public getImxServerHttpOptions(objParams: any) {
    let headers = new HttpHeaders({
      "Content-Type": "application/json",
    });
    let params = new HttpParams();

    for (let key in objParams) {
      const value = objParams[key];
      if (value !== null && value !== undefined) {
        params = params.set(key, value);
      }
    }

    return { params: params ? params : undefined, headers: headers };
  }

  public getUserArr(): any[] {
    return this.userArr || [];
  }

  public getUsername(): string {
    return this.user.username || "";
  }

  public getUserRoles(): any[] {
    return this.user.roles ? this.user.roles : [];
  }

  public getUserGroups(): string[] {
    const ignored = ["offline_access", "imx-user", "imx-relay", "imx-admin", "uma_authorization"];

    return this.getUserRoles().filter(
      (role: string) => !ignored.includes(role) && !role.startsWith("default-roles-"),
    );
  }

  public isAuthenticated(): boolean {
    return Object.keys(this.user).length !== 0;
  }

  public isInit(): boolean {
    return this.init;
  }

  public async loadEnv(): Promise<boolean> {
    this.init = false;
    try {
      Object.assign(this.config, environment);
      await this.loadApiConfig();
      await this.fetchChangelog();
      this.init = true;
      return true;
    } catch (err) {
      this.error = toApiError(err).message || "Something went wrong loading the environment";
      throw err;
    }
  }

  public logout(): void {
    localStorage.clear();
    document.documentElement.style.display = "none";
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) window.location.reload();
    });
    window.location.href = "/logout";
  }

  public async wait(field: string) {
    return new Promise((resolve) => {
      let interval = setInterval(() => {
        if (this.config[field]) {
          resolve(true);
          clearInterval(interval);
        }
      }, 100);
    });
  }

  public async waitInit() {
    return new Promise((resolve) => {
      let interval = setInterval(() => {
        if (this.init) {
          resolve(true);
          clearInterval(interval);
        }
      }, 100);
    });
  }

  public async waitUser() {
    return new Promise((resolve) => {
      let interval = setInterval(() => {
        if (Object.keys(this.user).length !== 0) {
          resolve(true);
          clearInterval(interval);
        }
      }, 100);
    });
  }

  // Private Functions

  private didRolesChange(
    oldUser: { roles?: string[] },
    currentUser: { roles?: string[] },
  ): boolean {
    if (oldUser.roles === undefined) {
      oldUser = JSON.parse(localStorage.getItem("user") ?? "null");
      if (oldUser === null) return false;
    }
    const previous = new Set(oldUser.roles ?? []);
    const current = new Set(currentUser.roles ?? []);
    return previous.size !== current.size || [...previous].some((role) => !current.has(role));
  }

  private parseMD(data: string): MarkdownChangelog[] {
    let result: MarkdownChangelog[] = [];
    let versionBlocks = data.split(/^## /gm).slice(1);

    for (let block of versionBlocks) {
      let lines = block
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0);

      let header = lines[0]?.replace(/^\[([^\]]+)\]\([^)]+\)/, "$1");
      let headerMatch = header?.match(/^(\S+)\s+\((\d{4}-\d{2}-\d{2})\)$/);
      if (!headerMatch) continue;

      let version = headerMatch[1];
      let date = headerMatch[2];
      let sections: { title: string; items: string[] }[] = [];
      let currentSection: { title: string; items: string[] } | null = null;

      for (const line of lines.slice(1)) {
        let sectionMatch = line.match(/^### (.*)/);
        if (sectionMatch) {
          if (currentSection) sections.push(currentSection);
          currentSection = {
            title: sectionMatch[1],
            items: [],
          };
          continue;
        }

        let bulletMatch = line.match(/^\* (.*)/);
        if (bulletMatch && currentSection) {
          let text = bulletMatch[1];
          const metadataStart = text.indexOf("(");
          if (metadataStart !== -1) text = text.slice(0, metadataStart);
          currentSection.items.push(text.trim());
        }
      }
      if (currentSection) {
        sections.push(currentSection);
      }
      result.push({
        version,
        date,
        sections,
      });
    }
    return result;
  }
}
