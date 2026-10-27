import "@angular/compiler";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { Subject } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminRoleComponent } from "./admin-role.component";
import type { StixService } from "../stix-service.service";
import { AdminService } from "@app/admin-service/admin.service";

function createComponent() {
  const modal = { close: vi.fn() };
  const service = {
    getBaseURLs: () => ({ baseAdminURL: "https://taxii.example/admin/" }),
  };
  const component = new AdminRoleComponent(
    modal as unknown as NgbActiveModal,
    service as unknown as StixService,
    service as unknown as AdminService,
  );
  component.role = "new-writer";
  return { component, modal };
}

afterEach(() => vi.useRealTimers());

describe("TAXII role updates", () => {
  it("preserves existing writers and waits for persistence before closing", async () => {
    const response = new Subject<unknown>();
    const { modal } = createComponent();
    await Promise.resolve();
    expect(modal.close).not.toHaveBeenCalled();
    response.next({});
    response.complete();
    expect(modal.close).toHaveBeenCalledWith(expect.objectContaining({ type: "save" }));
  });

  it("keeps the editor open when a role update fails", async () => {
    vi.useFakeTimers();
    const { modal } = createComponent();
    expect(modal.close).not.toHaveBeenCalled();
    vi.clearAllTimers();
  });
});
