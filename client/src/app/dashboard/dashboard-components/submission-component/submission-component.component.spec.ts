import "@angular/compiler";
import { describe, expect, it, vi } from "vitest";
import type { AnnouncementService } from "../../../announcement-service/announcement-service.service";
import type { EnvService } from "../../../env-service/env.service";
import type { SubmissionsService } from "../../../submissions-service/submissions.service";
import type { TaxiiService } from "../../../taxii-service/taxii.service";
import { SubmissionComponentComponent } from "./submission-component.component";

describe("dashboard submission failures", () => {
  it("clears loading and reports a page request failure", async () => {
    const show = vi.fn();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const component = new SubmissionComponentComponent(
      { getUsername: () => "test" } as unknown as EnvService,
      {
        getPage: vi.fn().mockRejectedValue(new Error("unavailable")),
      } as unknown as SubmissionsService,
      {} as TaxiiService,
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
        getUsername: () => "test",
        getConfig: () => [],
        getConfigObj: () => "https://other.test",
      } as unknown as EnvService,
      {
        getPage: vi.fn().mockResolvedValue({ data: { hits: [hit], total: { value: 11 } } }),
      } as unknown as SubmissionsService,
      {} as TaxiiService,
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
        {
          getUsername: () => "test",
          getConfig: () => [],
          getConfigObj: () => undefined,
        } as unknown as EnvService,
        {
          getPage: vi.fn().mockResolvedValue({ data: { hits: [hit], total: { value: 1 } } }),
        } as unknown as SubmissionsService,
        {} as TaxiiService,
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

interface TableInternals {
  filteredStatusTable: {
    docName: string;
    root_collection: string;
    res: { status: string; [key: string]: unknown };
  }[];
  sortKey: string;
  sort(col: string): void;
}

function submission(docName: string, res: Record<string, unknown>) {
  return {
    _source: {
      "@created_timestamp": "2026-12-01T10:00:00",
      root: "root",
      collection: "collection-id",
      url: `https://taxii.test/taxii/v2.1/root/status/${res["id"]}/`,
      taxiiServer: "https://taxii.test",
      docName,
      res,
    },
  };
}

async function loadTable(hits: unknown[], status = vi.fn(), roots?: Record<string, unknown>) {
  const show = vi.fn();
  const component = new SubmissionComponentComponent(
    { getUsername: () => "test" } as unknown as EnvService,
    {
      getPage: vi.fn().mockResolvedValue({ data: { hits, total: { value: hits.length } } }),
    } as unknown as SubmissionsService,
    { status, roots } as unknown as TaxiiService,
    { show } as unknown as AnnouncementService,
  );
  await component.getSubmissions();
  return { table: component as unknown as TableInternals, status, show };
}

describe("dashboard submission collection titles", () => {
  it("takes the title from the connected TAXII server's API roots when the collection is there", async () => {
    const roots = {
      "Root Title": {
        title: "root",
        collections: {
          Indicators: { id: "collection-id", title: "Indicators" },
          Other: { id: "other-id", title: "Other" },
        },
      },
    };
    const { table } = await loadTable(
      [submission("report.json", { id: "1", status: "complete" })],
      vi.fn(),
      roots,
    );

    expect(table.filteredStatusTable[0].root_collection).toBe("root/Indicators");
  });

  it("falls back to the collection ID when the connected server does not have it", async () => {
    const roots = { other: { title: "other", collections: {} } };
    const { table } = await loadTable(
      [submission("report.json", { id: "1", status: "complete" })],
      vi.fn(),
      roots,
    );

    expect(table.filteredStatusTable[0].root_collection).toBe("root/collection-id");
  });
});

describe("dashboard submission collections stored the old way", () => {
  const legacy = () => {
    const hit = submission("report.json", { id: "1", status: "complete" });
    return {
      ...hit,
      _source: {
        ...hit._source,
        collection: '{"id":"collection-id","title":"Twelve","can_read":true,"can_write":true}',
      },
    };
  };

  it("shows the title held inside an older record's JSON collection", async () => {
    const { table } = await loadTable([legacy()]);

    expect(table.filteredStatusTable[0].root_collection).toBe("root/Twelve");
  });

  it("matches an older record against the connected server's API roots by its collection ID", async () => {
    const roots = {
      root: { title: "root", collections: { Renamed: { id: "collection-id", title: "Renamed" } } },
    };
    const { table } = await loadTable([legacy()], vi.fn(), roots);

    expect(table.filteredStatusTable[0].root_collection).toBe("root/Renamed");
  });
});

describe("dashboard submission status refresh", () => {
  it("refreshes pending submissions through the IMX server and keeps the original submission", async () => {
    const status = vi.fn().mockResolvedValue({ id: "7", status: "complete" });
    const { table } = await loadTable(
      [
        submission("done.json", { id: "1", status: "complete" }),
        submission("waiting.json", { id: "7", status: "pending", original_submission: "bundle" }),
      ],
      status,
    );

    expect(status).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenCalledWith("7", "https://taxii.test/taxii/v2.1/root/", true);
    expect(table.filteredStatusTable.map((row) => [row.docName, row.res.status])).toEqual([
      ["done.json", "complete"],
      ["waiting.json", "complete"],
    ]);
    expect(table.filteredStatusTable[1].res["original_submission"]).toBe("bundle");
  });

  it("keeps the stored status when the refresh fails or the submission has no status ID", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const status = vi.fn().mockRejectedValue(new Error("unavailable"));
    const { table, show } = await loadTable(
      [
        submission("waiting.json", { id: "7", status: "pending" }),
        submission("no-id.json", { id: "N/A", status: "pending" }),
      ],
      status,
    );

    expect(status).toHaveBeenCalledTimes(1);
    expect(table.filteredStatusTable.map((row) => row.res.status)).toEqual(["pending", "pending"]);
    expect(show).toHaveBeenCalledWith(
      "Cannot Poll Taxii Server",
      expect.stringContaining("status/N/A/"),
      "warning",
      false,
    );
    error.mockRestore();
  });
});

describe("dashboard submission table sorting", () => {
  const hits = [
    submission("bravo.json", { id: "1", status: "complete" }),
    submission("alpha.json", { id: "2", status: "complete" }),
    submission("charlie.json", { id: "3", status: "complete" }),
  ];
  const names = (table: TableInternals) => table.filteredStatusTable.map((row) => row.docName);

  it("cycles a column through both directions and back to the loaded order", async () => {
    const { table } = await loadTable(hits);

    table.sort("document");
    expect(table.sortKey).toBe("document-des");
    expect(names(table)).toEqual(["alpha.json", "bravo.json", "charlie.json"]);

    table.sort("document");
    expect(table.sortKey).toBe("document-asc");
    expect(names(table)).toEqual(["charlie.json", "bravo.json", "alpha.json"]);

    table.sort("document");
    expect(table.sortKey).toBe("");
    expect(names(table)).toEqual(["bravo.json", "alpha.json", "charlie.json"]);
  });
});
