import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { MockStixService } from "@app/mockServices";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { AdminMainComponent } from "./admin-main.component";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { NgbActiveModal, NgbModal, NgbModalRef } from "@ng-bootstrap/ng-bootstrap";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminService } from "../admin-service/admin.service";
import { AnnouncementService } from "../announcement-service/announcement-service.service";
import { StixService } from "../stix-service.service";
import { FormsModule } from "@angular/forms";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

describe("AdminMainComponent", () => {
  let component: AdminMainComponent;
  let fixture: ComponentFixture<AdminMainComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [AdminMainComponent],
      imports: [FormsModule, FontAwesomeModule],
      providers: [
        MOCK_ENV_PROVIDER,
        NgbActiveModal,
        {
          provide: StixService,
          useClass: MockStixService,
        },
        provideHttpClient(withXhr(), withInterceptorsFromDi()),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(AdminMainComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  describe("deleting a role", () => {
    /** Confirms the delete dialog for a role and waits for the delete request to settle. */
    async function confirmRoleDelete(taxii: Promise<unknown>) {
      const admin = TestBed.inject(AdminService);
      const deleteRole = vi.spyOn(admin, "deleteRole").mockReturnValue(taxii);
      const show = vi.spyOn(TestBed.inject(AnnouncementService), "show").mockReturnValue(0);
      vi.spyOn(TestBed.inject(NgbModal), "open").mockReturnValue({
        componentInstance: {},
        result: Promise.resolve("confirm"),
      } as NgbModalRef);

      const tab = component as unknown as {
        currentRole: string | null;
        removeObject(type: "role", role: string): void;
      };
      tab.currentRole = "analysts";
      tab.removeObject("role", "analysts");
      await vi.waitFor(() => expect(deleteRole).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve));

      return { tab, deleteRole, show };
    }

    afterEach(() => vi.restoreAllMocks());

    it("deletes the role from the TAXII server and deselects it", async () => {
      const { tab, deleteRole, show } = await confirmRoleDelete(Promise.resolve({}));

      expect(deleteRole).toHaveBeenCalledWith("analysts");
      expect(tab.currentRole).toBeNull();
      expect(show).not.toHaveBeenCalled();
    });

    it("keeps a role the TAXII server does not know and says it is not there", async () => {
      const { tab, show } = await confirmRoleDelete(Promise.reject({ status: 404 }));

      expect(tab.currentRole).toBe("analysts");
      expect(show).toHaveBeenCalledTimes(1);
      expect(show.mock.calls[0][0]).toBe("Role not removed");
      expect(show.mock.calls[0][1]).toBe("Role analysts is not on the TAXII server.");
    });

    it("keeps the role selected and reports the failure when the TAXII server refuses", async () => {
      const { tab, show } = await confirmRoleDelete(Promise.reject({ status: 500 }));

      expect(tab.currentRole).toBe("analysts");
      expect(show).toHaveBeenCalledTimes(1);
      expect(show.mock.calls[0][0]).toBe("Error");
    });
  });

  describe("refreshing the Roles tab", () => {
    type RolesTab = {
      currentRole: string | null;
      roleDetails: { privileges: object[] };
      refreshAfterRoleDeleted(): void;
      refreshAfterRolePermissionChange(roleRemoved: boolean): void;
    };

    function selectRole() {
      vi.useFakeTimers();
      const admin = TestBed.inject(AdminService);
      const getAllRoles = vi.spyOn(admin, "getAllRoles").mockResolvedValue([]);
      const getAdminRole = vi.spyOn(admin, "getAdminRole").mockResolvedValue({ privileges: [] });
      const tab = component as unknown as RolesTab;
      tab.currentRole = "analysts";
      tab.roleDetails = { privileges: [{}, {}] };
      return { tab, getAllRoles, getAdminRole };
    }

    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it("deselects a deleted role at once and reloads the role list after the pause", () => {
      const { tab, getAllRoles, getAdminRole } = selectRole();
      tab.refreshAfterRoleDeleted();

      expect(tab.currentRole).toBeNull();
      expect(tab.roleDetails.privileges).toEqual([]);
      expect(getAllRoles).not.toHaveBeenCalled();

      vi.runAllTimers();
      expect(getAllRoles).toHaveBeenCalledTimes(1);
      expect(getAdminRole).not.toHaveBeenCalled();
    });

    it("deselects a role whose last collection permission was removed", () => {
      const { tab, getAllRoles, getAdminRole } = selectRole();
      tab.refreshAfterRolePermissionChange(true);
      vi.runAllTimers();

      expect(tab.currentRole).toBeNull();
      expect(tab.roleDetails.privileges).toEqual([]);
      expect(getAllRoles).toHaveBeenCalledTimes(1);
      expect(getAdminRole).not.toHaveBeenCalled();
    });

    it("keeps the role selected and reloads its permissions when it still has some", () => {
      const { tab, getAllRoles, getAdminRole } = selectRole();
      tab.refreshAfterRolePermissionChange(false);
      vi.runAllTimers();

      expect(tab.currentRole).toBe("analysts");
      expect(getAllRoles).toHaveBeenCalledTimes(1);
      expect(getAdminRole).toHaveBeenCalledWith("analysts");
    });
  });
});
