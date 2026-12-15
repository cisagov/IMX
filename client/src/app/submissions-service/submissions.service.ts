import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { EnvService } from "../env-service/env.service";

@Injectable({ providedIn: "root" })
export class SubmissionsService {
  // Private Vars
  private error: string = "";

  constructor(
    private readonly httpClient: HttpClient,
    private readonly envService: EnvService,
  ) {}

  // API Calls
  // TAXII

  public async getPage(page: number, currentSelection: string): Promise<any> {
    const users = this.getUsers(currentSelection);

    return new Promise((resolve, reject) => {
      const params = { page: page, users: users };
      const options = this.envService.getImxServerHttpOptions(params);
      this.httpClient.get(`${this.envService.imxServerUrl}/submissions/taxii`, options).subscribe({
        next: (data) => resolve(data),
        error: (err) => {
          this.processError(err, `Error Getting Page of Submissions`);
          reject(err);
        },
      });
    });
  }

  public async getSubmissionByID(docID: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const params = { doc_id: docID };
      const options = this.envService.getImxServerHttpOptions(params);
      this.httpClient
        .get(`${this.envService.imxServerUrl}/submissions/taxii/doc`, options)
        .subscribe({
          next: (data) => resolve(data),
          error: (err) => {
            this.processError(err, `Error Getting Submission: ${docID}`);
            reject(err);
          },
        });
    });
  }

  public async getSubmissionByStatusID(statusID: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const params = { status_id: statusID };
      const options = this.envService.getImxServerHttpOptions(params);
      this.httpClient
        .get(`${this.envService.imxServerUrl}/submissions/taxii/status`, options)
        .subscribe({
          next: (data) => resolve(data),
          error: (err) => {
            this.processError(err, `Error Getting Submission: ${statusID}`);
            reject(err);
          },
        });
    });
  }

  public async aggregateSubmissions(user: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const params = { user: user };
      const options = this.envService.getImxServerHttpOptions(params);
      this.httpClient
        .get(`${this.envService.imxServerUrl}/submissions/taxii/stats`, options)
        .subscribe({
          next: (data) => resolve(data),
          error: (err) => {
            this.processError(err, `Error Aggregating Submissions`);
            reject(err);
          },
        });
    });
  }

  public async searchSubmissions(query: any): Promise<any> {
    return new Promise((resolve, reject) => {
      const params = { query: btoa(JSON.stringify(query)) };
      const options = this.envService.getImxServerHttpOptions(params);
      this.httpClient
        .get(`${this.envService.imxServerUrl}/submissions/taxii/search`, options)
        .subscribe({
          next: (data) => resolve(data),
          error: (err) => {
            this.processError(err, `Error Searching Submissions`);
            reject(err);
          },
        });
    });
  }

  // API Calls
  // MISP

  public async getMispSubmission(page: number, currentSelection: string) {
    const users = this.getUsers(currentSelection);

    return new Promise((resolve, reject) => {
      const params = { from_: page, users: users };
      const options = this.envService.getImxServerHttpOptions(params);
      this.httpClient.get(`${this.envService.imxServerUrl}/submissions/misp`, options).subscribe({
        next: (data) => resolve(data),
        error: (err) => {
          this.processError(err, `Error Aggregating Submissions`);
          reject(err);
        },
      });
    });
  }

  // Public Functions

  public get getError(): string {
    return this.error || "";
  }

  // Private Functions

  private getUsers(currentSelection: string): string {
    let users = currentSelection;
    const groupInfo = this.envService.getGroupInfo();

    if (currentSelection && currentSelection.includes("(group)")) {
      users = "";
      let splitStr = currentSelection.split(" (");
      let group = splitStr[0];
      for (let user of groupInfo?.[group] ?? []) {
        users += `${user.user}+`;
      }
    }

    return users;
  }

  private processError(err: any, defaultMessage: string): void {
    if (err.status && err.status === 404) this.error = "";
    else this.error = err.message || defaultMessage;
  }
}
