import "@angular/compiler";
import { HttpClient, HttpHeaders, HttpParams } from "@angular/common/http";
import { of, throwError } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import type { EnvService } from "../../env-service/env.service";
import type { AnnouncementService } from "../../announcement-service/announcement-service.service";
import { SavedBundlesService } from "./saved-bundles.service";

const env = {
  imxServerUrl: "https://imx.example/api",
  getGroupInfo: () => ({ analysts: [{ user: "reader one" }, { user: "reader-two" }] }),
  getImxServerHttpOptions: (params: Record<string, string> | undefined) => ({
    headers: new HttpHeaders(),
    params: new HttpParams({ fromObject: params }),
  }),
} as unknown as EnvService;

const announcementService = {
  show: vi.fn(),
} as unknown as AnnouncementService;

describe("saved-bundle requests", () => {
  it.each([
    { submissionID: undefined, expectedSubmissionID: "" },
    { submissionID: "submission-123", expectedSubmissionID: "submission-123" },
  ])(
    "posts a flat saved-bundle payload with submission ID $expectedSubmissionID",
    async ({ submissionID, expectedSubmissionID }) => {
      const response = { id: "saved-bundle-1" };
      const post = vi.fn(() => of(response));
      const service = new SavedBundlesService(
        { post } as unknown as HttpClient,
        env,
        announcementService,
      );
      const bundle = {
        bundle: { type: "bundle", id: "bundle--example", objects: [] },
        new_version_objects: ["indicator--example"],
        publicationServer: "default",
        publicationRoot: "cti",
        publicationStatus: "unpublished",
        name: "Analyst working bundle",
        tlp: "TLP:GREEN",
        submission_id: submissionID,
        internal_status: "draft",
        created: "2026-10-08T12:00:00Z",
        modified: "2026-10-08T13:00:00Z",
      };

      await expect(service.postSavedBundle(bundle)).resolves.toEqual(response);
      expect(post).toHaveBeenCalledWith(
        "https://imx.example/api/bundles",
        {
          bundle: bundle.bundle,
          new_version_objects: bundle.new_version_objects,
          publication_server: "default",
          publication_root: "cti",
          publication_status: "unpublished",
          name: "Analyst working bundle",
          tlp: "TLP:GREEN",
          submission_id: expectedSubmissionID,
          internal_status: "draft",
          created: "2026-10-08T12:00:00Z",
          modified: "2026-10-08T13:00:00Z",
        },
        expect.objectContaining({ headers: expect.any(HttpHeaders) }),
      );
    },
  );

  it("rejects a failed save and makes the failure available to the caller", async () => {
    const failure = new Error("Bundle storage unavailable");
    const post = vi.fn(() => throwError(() => failure));
    const service = new SavedBundlesService(
      { post } as unknown as HttpClient,
      env,
      announcementService,
    );
    await expect(service.postSavedBundle({ bundle: { objects: [] }, name: "Draft" })).rejects.toBe(
      failure,
    );
    expect(service.getError).toBe("Bundle storage unavailable");
  });

  it("preserves Unicode search text and scopes search to the selected group", async () => {
    const get = vi.fn((_url: string, _options: { params: HttpParams }) => of({ data: [] }));
    const service = new SavedBundlesService(
      { get } as unknown as HttpClient,
      env,
      announcementService,
    );
    const query = { query_string: { query: "résumé / 雪" } };
    await service.getSavedBundles(1, "", "analysts (group)", query);
    const [url, options] = get.mock.calls[0]!;
    expect(url).toBe("https://imx.example/api/bundles");
    const bytes = Uint8Array.from(atob(options.params.get("query")!), (char) => char.charCodeAt(0));
    expect(JSON.parse(new TextDecoder().decode(bytes))).toEqual(query);
    expect(options.params.get("users")).toBe("reader one+reader-two");
  });

  it.each([
    { hits: [{ _id: "doc-1", _source: { name: "Report" } }], taken: true },
    { hits: [], taken: false },
  ])("finds a saved bundle by exact name (taken: $taken)", async ({ hits, taken }) => {
    const get = vi.fn((_url: string, _options: { params: HttpParams }) =>
      of({ data: { hits: { hits, total: { value: hits.length } } } }),
    );
    const service = new SavedBundlesService(
      { get } as unknown as HttpClient,
      env,
      announcementService,
    );
    await expect(service.findByName("Report", "reader one")).resolves.toEqual(hits[0]);
    await expect(service.isNameTaken("Report", "reader one")).resolves.toBe(taken);
    const [, options] = get.mock.calls[0]!;
    expect(JSON.parse(atob(options.params.get("query")!))).toEqual({
      term: { "name.keyword": "Report" },
    });
    expect(options.params.get("users")).toBe("reader one");
  });

  it("treats a missing bundle store as an unused name but rejects other failures", async () => {
    const failure = { status: 500, message: "unavailable" };
    const get = vi
      .fn()
      .mockReturnValueOnce(throwError(() => ({ status: 404 })))
      .mockReturnValueOnce(throwError(() => failure));
    const service = new SavedBundlesService(
      { get } as unknown as HttpClient,
      env,
      announcementService,
    );
    await expect(service.isNameTaken("Report", "reader one")).resolves.toBe(false);
    await expect(service.isNameTaken("Report", "reader one")).rejects.toBe(failure);
  });

  it("keeps the document ID separate from saved content and rejects failed updates", async () => {
    const failure = new Error("unavailable");
    const put = vi.fn(() => throwError(() => failure));
    const service = new SavedBundlesService(
      { put } as unknown as HttpClient,
      env,
      announcementService,
    );
    const bundle = { _id: "doc/1", _source: { name: "Renamed", bundle: [] } };
    await expect(service.updateSavedBundle(bundle)).rejects.toBe(failure);
    expect(put).toHaveBeenCalledWith(
      "https://imx.example/api/bundles",
      { doc_id: bundle._id, bundle: bundle._source },
      expect.any(Object),
    );
  });
});
