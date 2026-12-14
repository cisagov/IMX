import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { EnvService } from "@app/env-service/env.service";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";

@Injectable({
  providedIn: "root",
})
export class SavedBundlesService {
  // Private Vars
  private error: string = "";

  constructor(
    private readonly httpClient: HttpClient,
    private readonly envService: EnvService,
    private readonly announcementService: AnnouncementService,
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
          this.processError(err, `Error Deleting Bundle: ${docID}`);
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
    let queryString =
      query != ""
        ? (() => {
            const str = JSON.stringify(query);
            const bytes = new TextEncoder().encode(str);
            let binary = "";
            for (let i = 0; i < bytes.byteLength; i++) {
              binary += String.fromCharCode(bytes[i]);
            }
            return btoa(binary);
          })()
        : "";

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
        next: (data: any) => {
          resolve(data);
        },
        error: (err) => {
          this.processError(err, `Error Getting Bundles`);
          reject(err);
        },
      });
    });
  }

  // Resolves to the saved bundle with exactly this name, if the selected users have one.
  public async findByName(name: string, selection: string): Promise<any> {
    if (!name) return undefined;

    const query = { term: { "name.keyword": name } };

    try {
      const result = await this.getSavedBundles(1, "na", selection, query);

      return result?.data?.hits?.hits?.[0];
    } catch (err: any) {
      // The server answers 404 while no bundle has been saved yet.
      if (err?.status === 404) return undefined;

      throw err;
    }
  }

  public async isNameTaken(name: string, selection: string): Promise<boolean> {
    return (await this.findByName(name, selection)) !== undefined;
  }

  public async postSavedBundle(bundle: any): Promise<any> {
    return new Promise((resolve, reject) => {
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
      const options = this.envService.getImxServerHttpOptions(undefined);
      const url = `${this.envService.imxServerUrl}/bundles`;
      this.httpClient.post(url, payload, options).subscribe({
        next: (data: any) => {
          this.announcementService.show(
            "Bundle Saved",
            `Bundle has been saved with Report No: [${data.reportNo}]`,
            "success",
            false,
          );
          resolve(data);
        },
        error: (err) => {
          this.processError(err, `Error Saving Bundle`);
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
        next: (data) => {
          this.announcementService.show(
            "Bundle Updated",
            `Bundle with Report No: [${payload.bundle.reportNo}] updated.`,
            "success",
            false,
          );
          resolve(data);
        },
        error: (err) => {
          this.processError(err, `Error Updating Bundle: ${obj._id}`);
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

  private getUsers(selection: string): string {
    const groupInfo = this.envService.getGroupInfo();
    const users = selection?.includes("(group)")
      ? (groupInfo[selection.split(" (")[0]] ?? [])
          .map((user: { user: string }) => user.user)
          .join("+")
      : selection;

    return users;
  }

  private processError(err: any, defaultMessage: string): void {
    if (err.status && err.status === 404) this.error = "";
    else this.error = err.message || defaultMessage;
  }
}
