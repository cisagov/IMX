import { Injectable } from "@angular/core";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { fromEvent, NEVER, Observable, of, takeUntil } from "rxjs";

import { EnvService } from "../env-service/env.service";

import { TaxiiService } from "@app/taxii-service/taxii.service";
import { ManifestResponse, QueryStixResponse } from "./types";

/**
 * Build the notifier that cancels a request when an abort signal fires.
 *
 * Piped into a request with `takeUntil`, it cancels the request. The promise wrapping that
 * request then never settles, so whatever the caller was going to do with the response
 * (including sending further requests) is abandoned without running its error handling.
 * @param signal abort signal to follow; when omitted the request is never cancelled
 * @returns an observable that emits once the signal aborts, or straight away if it already has
 */
function untilAborted(signal?: AbortSignal): Observable<unknown> {
  if (!signal) return NEVER;
  if (signal.aborted) return of(undefined);
  return fromEvent(signal, "abort");
}

interface QueryStixArg {
  query: string;
  globalSearchEnabled: boolean;
  global: GlobalSearchBody | null;
  target?: string;
}

interface GlobalSearchBody {
  query: string;
  from?: number;
  size?: string;
}

/** Sends the search page's TAXII object queries and deletions to the IMX server */
@Injectable({ providedIn: "root" })
export class TaxiiQueryService {
  taxiiServer: string = `${this.envService.getConfigObj("taxiiServer", "url")}taxii/${this.envService.getConfigObj("taxiiServer", "apiVersion")}/`;

  private stixError: string = "";
  private isLoading: boolean = false;

  constructor(
    private http: HttpClient,
    private envService: EnvService,
    private taxiiService: TaxiiService,
  ) {}

  /**
   * Get the message from the most recent failed request
   * @returns the message, or an empty string if no request has failed
   */
  public get error() {
    return this.stixError;
  }
  /**
   * Get the service's loading flag
   * @returns false; no request sets the flag at present
   */
  public get loading() {
    return this.isLoading;
  }

  //STIX Object CRUD

  /**
   * Delete a STIX object from the selected collection of the selected API root. The request goes
   * to the IMX server, which forwards it to the TAXII server.
   *
   * When `modified` is given only that version of the object is deleted; otherwise every version
   * is deleted. A failed request is recorded in `error` before the promise rejects.
   * @param id ID of the STIX object to delete
   * @param modified `modified` timestamp of the version to delete; omit to delete every version
   * @returns a promise that resolves with the TAXII server's response, or rejects with the HTTP
   * error
   */
  public deleteStix(id: string, modified?: string): Promise<unknown> {
    const options = this.envService.getImxServerHttpOptions(undefined);
    return new Promise((resolve, reject) => {
      const url = `${this.envService.imxServerUrl}/taxii/delete/stix`;
      const payload = {
        id: id,
        modified: modified,
        root_url: `${this.taxiiService.roots[this.taxiiService.selectedApiRoot].url}`,
        col_id: `${this.taxiiService.roots[this.taxiiService.selectedApiRoot].collections[this.taxiiService.selectedCollectionTitle].id}`,
        target: this.taxiiService.selectedTaxiiServer,
      };
      this.http.post(url, payload, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err) => {
          this.processError(err);
          return reject(err);
        },
      });
    });
  }

  /**
   * Query TAXII for objects based on search filters. A failed request is recorded in `error`
   * before the promise rejects.
   * @param args the search to run: `query` is the TAXII query string (e.g.
   * `?match[type]=indicator&limit=100`), `globalSearchEnabled` is true to search the whole server
   * and false to search the selected collection, and `global` is the body of a global search
   * @param signal cancels the request when aborted; the returned promise then never settles
   * @returns a promise that resolves with the response, with the HTTP response headers attached
   * as `headers`
   */
  public queryStix(args: QueryStixArg, signal?: AbortSignal): Promise<QueryStixResponse> {
    const options = this.envService.getImxServerHttpOptions(undefined);
    const url = args.globalSearchEnabled
      ? `${this.envService.imxServerUrl}/taxii/query/global`
      : `${this.envService.imxServerUrl}/taxii/query/stix`;
    const payload = args.globalSearchEnabled
      ? {
          ...(args.target ? { target: args.target } : this.getGlobalSearchContext()),
          query: args.query,
          body: args.global,
        }
      : {
          target: this.taxiiService.selectedTaxiiServer,
          query: args.query,
          root_url: `${this.taxiiService.roots[this.taxiiService.selectedApiRoot].url}`,
          col_id: `${this.taxiiService.roots[this.taxiiService.selectedApiRoot].collections[this.taxiiService.selectedCollectionTitle].id}`,
        };

    return new Promise((resolve, reject) => {
      // Read the full response so callers can page with the X-TAXII-Date-Added-Last header (AIS).
      // The envelope is returned with the response headers attached as `headers`.
      this.http
        .post<Omit<QueryStixResponse, "headers">>(url, payload, { ...options, observe: "response" })
        .pipe(takeUntil(untilAborted(signal)))
        .subscribe({
          next: (res) => {
            return resolve({ ...(res.body ?? {}), headers: res.headers });
          },
          error: (err) => {
            this.processError(err);
            return reject(err);
          },
        });
    });
  }

  /**
   * Resolve the global-search target and TAXII service root. The active connection can still be
   * initializing when cache setup requests marking definitions, so fall back to configured
   * server entries instead of dereferencing an unset selectedTaxiiServerUrl.
   */
  private getGlobalSearchContext(): { target: string } {
    const activeTarget = this.taxiiService.selectedTaxiiServer;
    if (activeTarget) return { target: activeTarget };

    const savedTarget = localStorage.getItem("selectedTaxiiServer") ?? "";
    if (savedTarget) return { target: savedTarget };

    const configuredTargets =
      typeof this.envService.getConfig === "function"
        ? ((this.envService.getConfig("taxii_servers") ?? []) as string[])
        : [];
    const target = configuredTargets.find(Boolean);
    if (!target) throw new Error("No configured TAXII server is available for global search");

    return { target };
  }

  /**
   * Query TAXII for the manifest entries matching a query. A failed request is recorded in
   * `error` before the promise rejects.
   * @param query TAXII query string, e.g. `?match[id]=indicator--...`
   * @param apiRoot key of the API root to search; defaults to the selected API root
   * @param collection ID of the collection to search; defaults to the selected collection
   * @param signal cancels the request when aborted; the returned promise then never settles
   * @returns a promise that resolves with the manifest entries found
   */
  public queryStixManifests(
    query: string,
    apiRoot: string | null = null,
    collection: string | null = null,
    signal?: AbortSignal,
  ): Promise<ManifestResponse> {
    const options = this.envService.getImxServerHttpOptions(undefined);
    const url = `${this.envService.imxServerUrl}/taxii/query/manifests`;

    const payload = {
      target: this.taxiiService.selectedTaxiiServer,
      root_url: apiRoot
        ? `${this.taxiiService.roots[apiRoot].url}`
        : `${this.taxiiService.roots[this.taxiiService.selectedApiRoot].url}`,
      col_id: collection
        ? collection
        : `${this.taxiiService.roots[this.taxiiService.selectedApiRoot].collections[this.taxiiService.selectedCollectionTitle].id}`,
      query: query,
    };

    return new Promise((resolve, reject) => {
      this.http
        .post<ManifestResponse>(url, payload, options)
        .pipe(takeUntil(untilAborted(signal)))
        .subscribe({
          next: (res) => {
            return resolve(res);
          },
          error: (err) => {
            this.processError(err);
            return reject(err);
          },
        });
    });
  }

  /**
   * Record a failed request's message so it can be read from `error`
   * @param err error response of the failed request
   */
  private processError(err: HttpErrorResponse): void {
    this.stixError = err.error.message || "Something went wrong";
    this.isLoading = false;
  }
}
