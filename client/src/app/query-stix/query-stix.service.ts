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

  public deleteStix(id: number, modified: number): Promise<any> {
    const options = this.envService.getImxServerHttpOptions(undefined);
    return new Promise((resolve, reject) => {
      const url = `${this.envService.imxServerUrl}/taxii/delete-stix`;
      const payload = {
        id: id,
        modified: modified,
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
      ? `${this.envService.imxServerUrl}/taxii/query-stix-global`
      : `${this.envService.imxServerUrl}/taxii/query-stix`;
    const payload = args.globalSearchEnabled
      ? {
          target: this.taxiiService.getSelectedTaxiiServer(),
          query: args.query,
          body: args.global,
        }
      : {
          target: this.taxiiService.getSelectedTaxiiServer(),
          query: args.query,
          root_url: `${this.taxiiService.getRoots()[this.taxiiService.getSelectedApiRoot()].url}`,
          col_id: `${this.taxiiService.getRoots()[this.taxiiService.getSelectedApiRoot()].collections[this.taxiiService.getSelectedCollection()].id}`,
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

  public queryStixManifests(
    query: string,
    apiRoot: string | null = null,
    collection = null,
  ): Promise<any> {
    const options = this.envService.getImxServerHttpOptions(undefined);
    const url = `${this.envService.imxServerUrl}/taxii/query-stix-manifests`;

    const payload = {
      target: this.taxiiService.getSelectedTaxiiServer(),
      root_url: apiRoot ? apiRoot : this.taxiiService.getSelectedApiRoot(),
      col_id: collection
        ? collection
        : `${this.taxiiService.getRoots()[this.taxiiService.getSelectedApiRoot()].collections[this.taxiiService.getSelectedCollection()].id}`,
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
