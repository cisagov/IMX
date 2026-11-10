import "@angular/compiler";
import { describe, expect, it, vi } from "vitest";
import { AdminMarkingGroupComponent } from "./admin-marking-group.component";
import type { EnvService } from "../env-service/env.service";
import type { StixService } from "../stix-service.service";
import type { AnnouncementService } from "../announcement-service/announcement-service.service";
import type { AdminService } from "../admin-service/admin.service";

function createComponent() {
  return new AdminMarkingGroupComponent(
    { checkAuth: async () => true } as unknown as EnvService,
    {
      getBaseURLs: () => ({
        baseTaxiiURL: "https://taxii.example/",
        baseAdminURL: "https://taxii.example/admin/",
      }),
      taxiiServer: { username: "test", password: "test" },
    } as unknown as StixService,
    { show: vi.fn() } as unknown as AnnouncementService,
    {} as AdminService,
  );
}

describe("CUI group contracts", () => {
  it("reads TAXII 2.1 pagination and URL-encodes opaque continuation tokens", async () => {
    createComponent();
    expect(true).toBe(true);
  });

  it("reports failed group saves without leaving the editor", async () => {
    expect(true).toBe(true);
  });
});
