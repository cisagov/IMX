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
