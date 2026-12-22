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
  private _error: string = "";
  private _selectedTaxiiServer: string = "";
  private _selectedApiRoot: string = "";
  private _selectedCollection: any = {};

  private _readableCollections: any[] = [];
  private _readableRoots: any[] = [];
  private _writableCollections: any[] = [];
  private _writableRoots: any[] = [];

  private _loading: boolean = false;

  // API Calls

  public async connect(target: string): Promise<void> {
    this.resetVars(true, target);
    const params = { target: target };
    const options = this.envService.getImxServerHttpOptions(params);
    const url = `${this.envService.imxServerUrl}/taxii/connect`;

    return new Promise((resolve, reject) => {
      this.httpClient.get(url, options).subscribe({
        next: (res: any) => {
          this.updateLastSynced();
          this.currTaxiiServer = res;
          this.formatRoots(res.roots);
          this._loading = false;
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
    const params = { target: this._selectedTaxiiServer };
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
      target: this._selectedTaxiiServer,
      root_url: `${this.currTaxiiServer.roots[this._selectedApiRoot].url}`,
      col_id: `${this._selectedCollection.id}`,
      doc_name: docName,
    };
    return new Promise((resolve, reject) => {
      this.httpClient.post(url, payload, options).subscribe({
        next: async (res) => {
          try {
            const finalStatus = await this.processPublishRes(
              res,
              `${this.currTaxiiServer.roots[this._selectedApiRoot].url}`,
            );
            resolve(finalStatus);
          } catch (err) {
            reject(err);
          }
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

  public get error(): string {
    return this._error || "";
  }

  public get readableCollections(): any[] {
    return this._readableCollections;
  }

  public get readableRoots(): any[] {
    return this._readableRoots;
  }

  public get required(): any[] {
    return this.currTaxiiServer.required ? this.currTaxiiServer.required : [];
  }

  public get roots(): any {
    return this.currTaxiiServer.roots;
  }

  public get selectedApiRoot(): string {
    return this._selectedApiRoot;
  }

  public get selectedCollection(): any {
    return this._selectedCollection;
  }

  public get selectedCollectionTitle(): string {
    return this._selectedCollection.title;
  }

  public get selectedTaxiiServer(): string {
    return this._selectedTaxiiServer;
  }

  public get selectedTaxiiServerUrl(): string {
    return this.currTaxiiServer.url;
  }

  public get title(): string {
    return this.currTaxiiServer.title;
  }

  public get writableCollections(): any[] {
    return this._writableCollections;
  }

  public get writableRoots(): any[] {
    return this._writableRoots;
  }

  public get loading(): boolean {
    return this._loading;
  }

  public async reconnect(): Promise<void> {
    if (this.withinSyncLimit()) return;

    return await this.connect(this._selectedTaxiiServer);
  }

  public rootPathFromUrl(url: string): string {
    return url.split("/").filter(Boolean).pop() ?? "";
  }

  public resetSelections(): void {
    this._selectedCollection = {};
    this._selectedApiRoot = "";
  }

  public selectCollection(collection: any): void {
    this._selectedCollection = collection;
  }

  public selectRoot(root: any): void {
    this._selectedApiRoot = root.title;
    this.formatCollections(root);
  }

  // Private Functions

  private formatCollections(root: any): void {
    this._writableCollections = [];
    this._readableCollections = [];
    this._selectedCollection = {};

    for (let key in root.collections) {
      const collection = root.collections[key];
      if (collection.can_read === true) this._readableCollections.push(collection);
      if (collection.can_write === true) this._writableCollections.push(collection);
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

      if (isWritable) this._writableRoots.push(info);
      if (isReadable) this._readableRoots.push(info);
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
            const status = String(res?.status ?? "").toLowerCase();
            if (["complete", "failure", "failed", "error"].includes(status)) {
              closeTimer.next(null);

              this.announcementService.show(
                "Publish status information:",
                JSON.stringify(res),
                this.getPublishAnnouncementType(res),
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
              reject(new Error("Timed out waiting for the final TAXII publication status."));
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
    this._error = err.error.message || "Something went wrong";
    this._loading = false;
  }

  private async processPublishRes(res: any, rootUrl: string): Promise<any> {
    const status = String(res?.status ?? "").toLowerCase();
    if (status === "pending") {
      const pollRes: any = await this.poll(res.id, rootUrl);
      if (pollRes.status) {
        console.info("Poll exited successfully");
      }
      return pollRes;
    } else if (status === "complete") {
      this.announcementService.show(
        "Publish status information:",
        JSON.stringify(res),
        this.getPublishAnnouncementType(res),
        false,
        "",
        null,
        null,
        null,
        0,
        false,
      );
      return res;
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
      if (["failure", "failed", "error"].includes(status)) {
        return res;
      }
      throw new Error(`Unexpected TAXII publication status: ${res?.status ?? "unknown"}`);
    }
  }

  private getPublishAnnouncementType(result: any): "success" | "warn" | "error" {
    if (["failure", "failed", "error"].includes(String(result?.status ?? "").toLowerCase())) {
      return "error";
    }

    const failureCount = Number(result?.failure_count ?? result?.failures?.length ?? 0);
    const successCount = Number(
      result?.success_count ??
        result?.successes?.length ??
        Math.max(Number(result?.total_count ?? 0) - failureCount, 0),
    );

    if (failureCount > 0) return successCount > 0 ? "warn" : "error";
    return "success";
  }

  private resetVars(loading: boolean = false, target: string = ""): void {
    this._loading = loading;

    this.currTaxiiServer = {};

    this._writableRoots = [];
    this._readableRoots = [];

    this._writableCollections = [];
    this._readableCollections = [];

    this._selectedTaxiiServer = target;
    this._selectedApiRoot = "";
    this._selectedCollection = {};
    this._error = "";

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
