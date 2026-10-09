import "@angular/compiler";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { Subject, throwError } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminRoleComponent } from "./admin-role.component";
import { emptyApiRoot } from "../types/admin";
import type { EnvService } from "../env-service/env.service";
import type { StixService } from "../stix-service.service";

function createComponent(post: HttpClient["post"]) {
  const modal = { close: vi.fn() };
  const service = {
    getBaseURLs: () => ({ baseAdminURL: "https://taxii.example/admin/" }),
    getCertHeader: async () => new HttpHeaders(),
  };
  const component = new AdminRoleComponent(
    modal as unknown as NgbActiveModal,
    { post } as HttpClient,
    service as unknown as StixService,
    {} as EnvService,
  );
  component.role = "new-writer";
  component.roleDetail.can_write = true;
  component.apiRoots = [
    {
      fragment: "root",
      apiRoot: emptyApiRoot(),
      rws: [{ cId: "collection", readers: [], writers: ["existing-writer"] }],
    },
  ];
  component.rootsToSave = ["root"];
  component.collectionsToSave = ["collection"];
  return { component, modal };
}

afterEach(() => vi.useRealTimers());

describe("TAXII role updates", () => {
  it("preserves existing writers and waits for persistence before closing", async () => {
    const response = new Subject<unknown>();
    const post = vi.fn(() => response);
    const { component, modal } = createComponent(post as unknown as HttpClient["post"]);
    const saving = component.save();
    await Promise.resolve();
    expect(modal.close).not.toHaveBeenCalled();
    expect(component.apiRoots[0]?.rws[0]?.writers).toEqual(["existing-writer", "new-writer"]);
    response.next({});
    response.complete();
    await saving;
    expect(modal.close).toHaveBeenCalledWith(expect.objectContaining({ type: "save" }));
  });

  it("keeps the editor open when a role update fails", async () => {
    vi.useFakeTimers();
    const post = vi.fn(() => throwError(() => new Error("unavailable")));
    const { component, modal } = createComponent(post as unknown as HttpClient["post"]);
    await component.save();
    expect(modal.close).not.toHaveBeenCalled();
    expect(component.errorMessages).toEqual(["Error: Please check role parameters."]);
    vi.clearAllTimers();
  });
});
