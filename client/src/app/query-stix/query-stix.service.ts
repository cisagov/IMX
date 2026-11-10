import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";

import { Observable, of } from "rxjs";

import { EnvService } from "../env-service/env.service";

import { MessageService } from "./message.service";
import { TaxiiService } from "@app/taxii-service/taxii.service";

interface QueryStixArg {
  query: string;
  globalSearchEnabled: boolean;
  global: GlobalSearchBody | null;
}

interface GlobalSearchBody {
  query: string;
  from: number;
  size: string;
}

@Injectable({ providedIn: "root" })
export class TAXIIClientService {
  taxiiServer: string = `${this.envService.getConfigObj("taxiiServer", "url")}taxii/${this.envService.getConfigObj("taxiiServer", "apiVersion")}/`;

  private stixError: string = "";
  private isLoading: boolean = false;

  constructor(
    private http: HttpClient,
    public messageService: MessageService,
    private envService: EnvService,
    private taxiiService: TaxiiService,
  ) {}

  public get error() {
    return this.stixError;
  }
  public get loading() {
    return this.isLoading;
  }

  //STIX Object CRUD

  /** DELETE: delete the STIX Object from the TAXII server */

  public deleteStix(id: string, modified?: string): Promise<any> {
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
   * Query TAXII for objects based on search filters
   */
  public queryStix(args: QueryStixArg): Promise<any> {
    const options = this.envService.getImxServerHttpOptions(undefined);
    const url = args.globalSearchEnabled
      ? `${this.envService.imxServerUrl}/taxii/query/global`
      : `${this.envService.imxServerUrl}/taxii/query/stix`;
    const payload = args.globalSearchEnabled
      ? {
          target: this.taxiiService.selectedTaxiiServer,
          query: args.query,
          body: args.global,
          root_url: this.taxiiService.selectedTaxiiServerUrl.replace("taxii/v2.1-os", ""),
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
      this.http.post<any>(url, payload, { ...options, observe: "response" }).subscribe({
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

  public queryStixManifests(
    query: string,
    apiRoot: string | null = null,
    collection = null,
  ): Promise<any> {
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

  private processError(err: any): void {
    this.stixError = err.error.message || "Something went wrong";
    this.isLoading = false;
  }

  /**
   * Handle Http operation that failed.
   * Let the app continue.
   *
   * @param operation - name of the operation that failed
   * @param result - optional value to return as the observable result
   */
  private handleError<T>(operation = "operation", result?: T) {
    return (error: any): Observable<T> => {
      // TODO: send the error to remote logging infrastructure
      console.error(error); // log to console instead

      // TODO: better job of transforming error for user consumption
      this.log(`${operation} failed: ${error.message}`);

      // Let the app keep running by returning an empty result.
      return of(result as T);
    };
  }

  /** Log a message with the MessageService */
  private log(message: string) {
    this.messageService.add(`${message}`);
  }
}
