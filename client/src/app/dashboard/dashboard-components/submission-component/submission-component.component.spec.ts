import { HttpClient } from "@angular/common/http";
import "@angular/compiler";
import { describe, expect, it, vi } from "vitest";
import type { AnnouncementService } from "../../../announcement-service/announcement-service.service";
import type { EnvService } from "../../../env-service/env.service";
import type { StixService } from "../../../stix-service.service";
import type { SubmissionsService } from "../../../submissions-service/submissions.service";
import { SubmissionComponentComponent } from "./submission-component.component";

describe("dashboard submission failures", () => {
  it("clears loading and reports a page request failure", async () => {
    const show = vi.fn();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const component = new SubmissionComponentComponent(
      {} as StixService,
      { getUsername: () => "test" } as unknown as EnvService,
      {
        getPage: vi.fn().mockRejectedValue(new Error("unavailable")),
      } as unknown as SubmissionsService,
      {} as HttpClient,
      { show } as unknown as AnnouncementService,
    );
    const loading = vi.fn();
    component.loadingChange.subscribe(loading);
    await component.getSubmissions();
    expect(component.submissionLoading).toBe(false);
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ message: "unavailable" }));
    error.mockRestore();
    expect(loading.mock.calls).toEqual([[true], [false]]);
  });
});

describe("dashboard submission table", () => {
  it("populates from the server's data envelope", async () => {
    const hit = {
      _source: {
        "@created_timestamp": "2026-12-01T10:00:00",
        root: "root",
        collection: "collection-id",
        url: "https://taxii.test/taxii/root/status/1/",
        taxiiServer: "https://taxii.test",
        docName: "report.json",
        res: { id: "1", status: "complete" },
      },
    };
    const component = new SubmissionComponentComponent(
      {
        apiRoots2: [],
        taxiiServer: {},
        imxServerConnectionError: "stale",
      } as unknown as StixService,
      {
        getUsername: () => "test",
        getConfig: () => [],
        getConfigObj: () => "https://other.test",
      } as unknown as EnvService,
      {
        getPage: vi.fn().mockResolvedValue({ data: { hits: [hit], total: { value: 11 } } }),
      } as unknown as SubmissionsService,
      {} as HttpClient,
      { show: vi.fn() } as unknown as AnnouncementService,
    );
    await component.getSubmissions();
    const state = component as unknown as {
      filteredStatusTable: { docName: string }[];
      totalStatusPages: number;
    };
    expect(state.filteredStatusTable.map((row) => row.docName)).toEqual(["report.json"]);
    expect(state.totalStatusPages).toBe(2);
    expect(component.submissionLoading).toBe(false);
  });

  it.each([
    {
      case: "a configured server name and stored collection title",
      source: { taxiiName: "ais", collectionTitle: "Indicators" },
      server: "AIS",
      rootCollection: "root/Indicators",
    },
    {
      case: "an older record that holds the server name in type",
      source: { type: "default" },
      server: "Default",
      rootCollection: "root/collection-id",
    },
    {
      case: "a record with no server name",
      source: {},
      server: "https://taxii.test",
      rootCollection: "root/collection-id",
    },
  ])(
    "labels the TAXII server and collection for $case",
    async ({ source, server, rootCollection }) => {
      const hit = {
        _source: {
          "@created_timestamp": "2026-12-01T10:00:00",
          root: "root",
          collection: "collection-id",
          url: "https://taxii.test/taxii/root/status/1/",
          taxiiServer: "https://taxii.test",
          docName: "report.json",
          res: { id: "1", status: "complete" },
          ...source,
        },
      };
      const component = new SubmissionComponentComponent(
        { apiRoots2: [], taxiiServer: {} } as unknown as StixService,
        {
          getUsername: () => "test",
          getConfig: () => [],
          getConfigObj: () => undefined,
        } as unknown as EnvService,
        {
          getPage: vi.fn().mockResolvedValue({ data: { hits: [hit], total: { value: 1 } } }),
        } as unknown as SubmissionsService,
        {} as HttpClient,
        { show: vi.fn() } as unknown as AnnouncementService,
      );
      await component.getSubmissions();
      const state = component as unknown as {
        filteredStatusTable: { currTaxiiServer: string; root_collection: string }[];
      };
      expect(state.filteredStatusTable).toHaveLength(1);
      expect(state.filteredStatusTable[0]).toMatchObject({
        currTaxiiServer: server,
        root_collection: rootCollection,
      });
    },
  );
});
