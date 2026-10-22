import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { timer, Subject, switchMap, takeUntil } from "rxjs";

import { EnvService } from "../env-service/env.service";
import { AnnouncementService } from "../announcement-service/announcement-service.service";

@Injectable({
  providedIn: "root",
})
export class TaxiiService {
  constructor(
    private readonly envService: EnvService,
    private readonly httpClient: HttpClient,
    private readonly announcementService: AnnouncementService,
  ) {}

  // Private Var
  private currTaxiiServer: any = {};

  private lastSynced: string = "";
  private error: string = "";
  private selectedTaxiiServer: string = "";
  private selectedApiRoot: string = "";
  private selectedCollection: string = "";

  private readableCollections: any[] = [];
  private readableRoots: any[] = [];
  private writableCollections: any[] = [];
  private writableRoots: any[] = [];

  private loading: boolean = false;
  private querying: boolean = false;

  // API Calls

  public async connect(target: string): Promise<void> {
    this.resetVars(true, target);
    const params = { target: target };
    const options = this.envService.getImxServerHttpOptions(params);
    const url = `${this.envService.imxServerUrl}/taxii/connect`;

    return new Promise((resolve, reject) => {
      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          console.log(res);
          this.updateLastSynced();
          this.currTaxiiServer = res;
          this.formatRoots(res.roots);
          this.loading = false;
          resolve();
        },
        error: (err) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public async discovery(): Promise<any> {
    const params = { target: this.selectedTaxiiServer };
    const options = this.envService.getImxServerHttpOptions(params);
    const url = `${this.envService.imxServerUrl}/taxii/discovery`;

    return new Promise((resolve, reject) => {
      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          resolve(res);
        },
        error: (err) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public async publish(bundle: any, docName: string): Promise<any> {
    const options = this.envService.getImxServerHttpOptions(undefined);
    const url = `${this.envService.imxServerUrl}/taxii/publish`;
    const payload = {
      bundle: bundle,
      target: this.selectedTaxiiServer,
      root_url: `${this.currTaxiiServer.roots[this.selectedApiRoot].url}`,
      col_id: `${this.currTaxiiServer.roots[this.selectedApiRoot].collections[this.selectedCollection].id}`,
      doc_name: docName,
    };
    return new Promise((resolve, reject) => {
      this.httpClient.post(url, payload, options).subscribe({
        next: (res) => {
          this.processPublishRes(res, `${this.currTaxiiServer.roots[this.selectedApiRoot].url}`);
          console.info(res);
          resolve(res);
        },
        error: (err) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  public async status(statusId: string, rootUrl: string, poll: boolean): Promise<any> {
    const params = {
      target: this.selectedTaxiiServer,
      root_url: rootUrl,
      status_id: statusId,
      poll: poll,
    };
    const options = this.envService.getImxServerHttpOptions(params);
    const url = `${this.envService.imxServerUrl}/taxii/status`;

    return new Promise((resolve, reject) => {
      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          resolve(res);
        },
        error: (err) => {
          this.processError(err);
          reject(err);
        },
      });
    });
  }

  // Public Functions

  public get contact(): string {
    return this.currTaxiiServer.contact;
  }

  public get description(): string {
    return this.currTaxiiServer.description;
  }

  public getError(): string {
    return this.error || "";
  }

  public getReadableCollections(): any[] {
    return this.readableCollections;
  }

  public getReadableRoots(): any[] {
    return this.readableRoots;
  }

  public getRequired(): any[] {
    return this.currTaxiiServer.required ? this.currTaxiiServer.required : [];
  }

  public getRoots(): any {
    return this.currTaxiiServer.roots;
  }

  public getSelectedApiRoot(): string {
    return this.selectedApiRoot;
  }

  public getSelectedCollection(): string {
    return this.selectedCollection;
  }

  public getSelectedTaxiiServer(): string {
    return this.selectedTaxiiServer;
  }

  public getSelectedTaxiiServerUrl(): string {
    return this.currTaxiiServer.url;
  }

  public get title(): string {
    return this.currTaxiiServer.title;
  }

  public getWritableCollections(): any[] {
    return this.writableCollections;
  }

  public getWritableRoots(): any[] {
    return this.writableRoots;
  }

  public isLoading(): boolean {
    return this.loading;
  }

  public isQuerying(): boolean {
    return this.querying;
  }

  public async reconnect(): Promise<void> {
    if (this.withinSyncLimit()) return;

    return await this.connect(this.selectedTaxiiServer);
  }

  public resetSelections(): void {
    this.selectedCollection = "";
    this.selectedApiRoot = "";
  }

  public selectCollection(collection: any): void {
    this.selectedCollection = collection.title;
  }

  public selectRoot(root: any): void {
    this.selectedApiRoot = root.title;
    this.formatCollections(root);
  }

  // Private Functions

  private formatCollections(root: any): void {
    this.writableCollections = [];
    this.readableCollections = [];
    this.selectedCollection = "";

    for (let key in root.collections) {
      const collection = root.collections[key];
      if (collection.can_read === true) this.readableCollections.push(collection);
      if (collection.can_write === true) this.writableCollections.push(collection);
    }
  }

  private formatRoots(roots: any[]): void {
    for (let root in roots) {
      let info = roots[root];
      let isWritable = false;
      let isReadable = false;

      if (!info.collections) continue;

      for (let key in info.collections) {
        const collection = info.collections[key];
        if (collection.can_read === true) isReadable = true;
        if (collection.can_write === true) isWritable = true;

        if (isReadable === true && isWritable === true) break;
      }

      if (isWritable) this.writableRoots.push(info);
      if (isReadable) this.readableRoots.push(info);
    }
  }

  private async poll(statusId: string, rootUrl: string) {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      const closeTimer = new Subject<any>();
      timer(1000, 5000)
        .pipe(
          switchMap(() => this.status(statusId, rootUrl, true)),
          takeUntil(closeTimer),
        )
        .subscribe({
          next: (res: any) => {
            const now = Date.now();
            const duration = (now - startTime) / 1000;
            if (res.status === "complete") {
              closeTimer.next(null);

              this.announcementService.show(
                "Publish status information:",
                JSON.stringify(res),
                "success",
                true,
                "",
                null,
                null,
                null,
                0,
                false,
              );

              resolve(res);
            } else if (duration > 600) {
              closeTimer.next(null);
              resolve(res);
            }
          },
          error: (err) => {
            closeTimer.next(null);
            reject(err);
          },
        });
    });
  }

  private processError(err: any): void {
    this.error = err.error.message || "Something went wrong";
    this.loading = false;
  }

  private async processPublishRes(res: any, rootUrl: string): Promise<void> {
    if (res.status === "pending") {
      const message = `Initial publish successful. Polling for status id: ${res.id}`;
      this.announcementService.show(
        "Publish status information:",
        message,
        "warn",
        false,
        "",
        null,
        null,
        null,
        0,
        false,
      );

      const pollRes: any = await this.poll(res.id, rootUrl);
      if (pollRes.status) {
        console.info("Poll exited successfully");
      }
    } else if (res.status === "complete") {
      this.announcementService.show(
        "Publish status information:",
        JSON.stringify(res),
        "success",
        false,
        "",
        null,
        null,
        null,
        0,
        false,
      );
    } else {
      this.announcementService.show(
        "Unknown Error in Publish Attempt:",
        JSON.stringify(res),
        "error",
        false,
        "",
        null,
        null,
        null,
        0,
        false,
      );
    }
  }

  private resetVars(loading: boolean = false, target: string = ""): void {
    this.loading = loading;

    this.currTaxiiServer = {};

    this.writableRoots = [];
    this.readableRoots = [];

    this.writableCollections = [];
    this.readableCollections = [];

    this.selectedTaxiiServer = target;
    this.selectedApiRoot = "";
    this.selectedCollection = "";
    this.error = "";

    localStorage.setItem("selectedTaxiiServer", target);
  }

  private updateLastSynced(): void {
    const now = new Date();
    this.lastSynced = now.toISOString();
  }

  private withinSyncLimit(): boolean {
    const now = Date.now();
    const prevSync = new Date(this.lastSynced);
    const prev = prevSync.getTime();
    const timeLimit = 10 * 60 * 1000;

    const diff = now - prev;

    return diff >= 0 && diff <= timeLimit;
  }
}
