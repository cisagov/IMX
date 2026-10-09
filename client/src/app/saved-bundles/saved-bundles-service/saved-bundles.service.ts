import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { EnvService } from "@app/env-service/env.service";

@Injectable({
  providedIn: "root",
})
export class SavedBundlesService {
  // Private Vars
  private error: string = "";

  constructor(
    private readonly httpClient: HttpClient,
    private readonly envService: EnvService,
  ) {}

  // API Calls

  public async deleteSavedBundle(docID: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const params = {
        doc_id: docID,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/bundles`;
      this.httpClient.delete(url, options).subscribe({
        next: (data) => resolve(data),
        error: (err) => {
          this.error = err.message || `Error Deleting Bundle: ${docID}`;
          reject(err);
        },
      });
    });
  }

  public async getSavedBundles(
    page: number,
    sortKey: string,
    selection: string,
    query: unknown = "",
  ): Promise<any> {
    let size = 10;
    if (sortKey === "") sortKey = "na";
    let from = (page - 1) * size;
    let users = this.getUsers(selection);
    let queryString = btoa(
      Array.from(new TextEncoder().encode(JSON.stringify(query)), (byte) =>
        String.fromCharCode(byte),
      ).join(""),
    );

    return new Promise((resolve, reject) => {
      const params = {
        sort: sortKey,
        from_: from,
        size: size,
        users: users,
        query: queryString,
      };
      const options = this.envService.getImxServerHttpOptions(params);
      const url = `${this.envService.imxServerUrl}/bundles`;
      this.httpClient.get(url, options).subscribe({
        next: (data) => resolve(data),
        error: (err) => {
          this.error = err.message || `Error Getting Bundles`;
          reject(err);
        },
      });
    });
  }

  public async postSavedBundle(bundle: any): Promise<any> {
    return new Promise((resolve, reject) => {
      console.log("POST");
      console.log(bundle);
      const payload = {
        bundle: bundle.bundle,
        new_version_objects: bundle.new_version_objects,
        publication_server: bundle.publicationServer,
        publication_root: bundle.publicationRoot,
        publication_status: bundle.publicationStatus,
        name: bundle.name,
        tlp: bundle.tlp,
        submission_id: bundle.submission_id || "",
        internal_status: bundle.internal_status,
        created: bundle.created,
        modified: bundle.modified,
      };
      console.log("PAYLOAD");
      console.log(payload);
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/bundles`;
      this.httpClient.post(url, payload, options).subscribe({
        next: (data) => {
          console.log("SAVED BUNDLE RES");
          console.log(data);
          resolve(data);
        },
        error: (err) => {
          this.error = err.message || `Error Saving Bundle`;
          reject(err);
        },
      });
    });
  }

  public async updateSavedBundle(obj: any): Promise<any> {
    return new Promise((resolve, reject) => {
      const payload = {
        doc_id: obj._id,
        bundle: obj._source,
      };
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/bundles`;
      this.httpClient.put(url, payload, options).subscribe({
        next: (data) => resolve(data),
        error: (err) => {
          this.error = err.message || `Error Updating Bundle: ${obj._id}`;
          reject(err);
        },
      });
    });
  }

  // Public Functions

  public getError(): string {
    return this.error || "";
  }

  // Private Functions

  private getUsers(selection: string): string {
    const groupInfo = this.envService.getGroupInfo();
    const users = selection?.includes("(group)")
      ? (groupInfo[selection.split(" (")[0]] ?? [])
          .map((user: { user: string }) => user.user)
          .join("+")
      : selection;

    return users;
  }
}
