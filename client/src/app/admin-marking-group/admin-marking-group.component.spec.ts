import "@angular/compiler";
import { HttpClient } from "@angular/common/http";
import { of, throwError } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import { AdminMarkingGroupComponent } from "./admin-marking-group.component";
import type { EnvService } from "../env-service/env.service";
import type { StixService } from "../stix-service.service";
import type { AnnouncementService } from "../announcement-service/announcement-service.service";
import type { AdminService } from "../admin-service/admin.service";

function createComponent(http: Partial<HttpClient>) {
  return new AdminMarkingGroupComponent(
    { checkAuth: async () => true } as unknown as EnvService,
    http as HttpClient,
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
    const marking = {
      id: "marking-definition--one",
      extensions: { "extension-definition--dff17fb3-edcb-4f99-ad1b-4b751c95738a": {} },
    };
    const get = vi.fn((_url: string) => of({ objects: [marking], more: true, next: "page/2+=" }));
    const component = createComponent({ get } as unknown as Partial<HttpClient>);
    component.api = "root";
    component.collection = { id: "cui" };
    expect(await component.getCUI("page/1+=")).toEqual([marking]);
    expect(get.mock.calls[0]?.[0]).toContain("next=page%2F1%2B%3D");
    expect(component.nextMarkingDef).toBe("page/2+=");
  });

  it("reports failed group saves without leaving the editor", async () => {
    const post = vi.fn(() => throwError(() => new Error("unavailable")));
    const component = createComponent({ post } as unknown as Partial<HttpClient>);
    component.page = 2;
    component.editingGroup = { name: "CUI", markings: [], users: [] };
    expect(await component.saveGroup()).toBe(false);
    expect(component.page).toBe(2);
  });
});
