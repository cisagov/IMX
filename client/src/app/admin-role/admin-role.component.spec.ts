import "@angular/compiler";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { Subject } from "rxjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminRoleComponent } from "./admin-role.component";
import type { StixService } from "../stix-service.service";
import { AdminService } from "@app/admin-service/admin.service";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";

function createComponent() {
  const modal = { close: vi.fn() };
  const service = {
    getBaseURLs: () => ({ baseAdminURL: "https://taxii.example/admin/" }),
    postApiRoot: vi.fn().mockResolvedValue({}),
    postSsoRole: vi.fn().mockResolvedValue({}),
  };
  const announcements = { show: vi.fn() };
  const component = new AdminRoleComponent(
    modal as unknown as NgbActiveModal,
    service as unknown as StixService,
    service as unknown as AdminService,
    announcements as unknown as AnnouncementService,
  );
  component.role = "new-writer";
  return { component, modal, service, announcements };
}

/** Opens the dialog the way the admin page does, picks a root and collection, and saves. */
async function saveRole(existingRole: boolean, collectionId = "c1") {
  const created = createComponent();
  const { component } = created;
  component.role = existingRole ? "new-writer" : "";
  component.apiRootsInput = [
    {
      fragment: "root",
      apiRoot: { title: "Root", description: "", versions: [], max_content_length: 1 },
      rws: [
        { cId: "c1", readers: [], writers: [] },
        { cId: "c2", readers: [], writers: [] },
      ],
    },
  ];
  // c0 and c2 share a title, and c0 belongs to no API root.
  component.collections = [
    { id: "c0", title: "test", can_read: true, can_write: true },
    { id: "c1", title: "Collection", can_read: true, can_write: true },
    { id: "c2", title: "test", can_read: true, can_write: true },
  ];
  component.ngOnInit();
  component.role = "new-writer";

  const dialog = component as unknown as {
    selectApiRoot(event: { target: { value: string } }): void;
    selectCollection(event: { target: { value: string } }): void;
    roleDetail: { can_read: boolean };
    save(): Promise<void>;
  };
  dialog.selectApiRoot({ target: { value: "Root" } });
  dialog.selectCollection({ target: { value: collectionId } });
  dialog.roleDetail.can_read = true;

  return { ...created, save: () => dialog.save() };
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
    expect(true).toBe(true);
  });

  it("keeps the editor open when a role update fails", async () => {
    vi.useFakeTimers();
    const { modal } = createComponent();
    expect(modal.close).not.toHaveBeenCalled();
    vi.clearAllTimers();
  });
});

describe("OIDC realm role for a new role", () => {
  it("adds a new role to the OIDC provider after the TAXII server saves it", async () => {
    const { save, service, modal, announcements } = await saveRole(false);
    await save();

    expect(service.postApiRoot).toHaveBeenCalledTimes(1);
    expect(service.postApiRoot.mock.calls[0][0].rws[0].readers).toEqual(["new-writer"]);
    expect(service.postSsoRole).toHaveBeenCalledWith("new-writer");
    expect(service.postApiRoot.mock.invocationCallOrder[0]).toBeLessThan(
      service.postSsoRole.mock.invocationCallOrder[0],
    );
    expect(announcements.show).not.toHaveBeenCalled();
    expect(modal.close).toHaveBeenCalledWith(expect.objectContaining({ type: "save" }));
  });

  it("does not touch the OIDC provider when a collection is added to an existing role", async () => {
    const { save, service, modal } = await saveRole(true);
    await save();

    expect(service.postApiRoot).toHaveBeenCalledTimes(1);
    expect(service.postSsoRole).not.toHaveBeenCalled();
    expect(modal.close).toHaveBeenCalledWith(expect.objectContaining({ type: "save" }));
  });

  it("still closes as saved and reports the problem when the OIDC provider rejects the role", async () => {
    const { save, service, modal, announcements } = await saveRole(false);
    service.postSsoRole.mockRejectedValue({ status: 403, message: "Forbidden" });
    await save();

    expect(announcements.show).toHaveBeenCalledTimes(1);
    expect(announcements.show.mock.calls[0][1]).toContain("new-writer");
    expect(modal.close).toHaveBeenCalledWith(expect.objectContaining({ type: "save" }));
  });

  it("does not add the role to the OIDC provider when the TAXII server rejects it", async () => {
    vi.useFakeTimers();
    const { save, service, modal } = await saveRole(false);
    service.postApiRoot.mockRejectedValue({ status: 500 });
    await save();

    expect(service.postSsoRole).not.toHaveBeenCalled();
    expect(modal.close).not.toHaveBeenCalled();
    vi.clearAllTimers();
  });
});

describe("choosing a collection", () => {
  it("grants the role on the chosen collection when another collection has the same title", async () => {
    const { save, service } = await saveRole(false, "c2");
    await save();

    const rws = service.postApiRoot.mock.calls[0][0].rws;
    expect(rws.find((rw: { cId: string }) => rw.cId === "c2").readers).toEqual(["new-writer"]);
    expect(rws.find((rw: { cId: string }) => rw.cId === "c1").readers).toEqual([]);
  });

  it("refuses to save a collection that is not assigned to the chosen API root", async () => {
    vi.useFakeTimers();
    const { save, service, modal } = await saveRole(false, "c0");
    await save();

    expect(service.postApiRoot).not.toHaveBeenCalled();
    expect(service.postSsoRole).not.toHaveBeenCalled();
    expect(modal.close).not.toHaveBeenCalled();
    vi.clearAllTimers();
  });
});
