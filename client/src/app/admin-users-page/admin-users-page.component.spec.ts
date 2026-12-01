import "@angular/compiler";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminUsersPageComponent } from "./admin-users-page.component";
import type { AdminService } from "../admin-service/admin.service";
import type { AnnouncementService } from "../announcement-service/announcement-service.service";
import type { EnvService } from "../env-service/env.service";
import { keycloakAddUserUrl } from "../shared/utils/admin.utils";
import type { AdminUser } from "../types/admin";

const taxiiUser: AdminUser = { user: "alice", roles: ["analysts"], authType: "Basic" };
const ssoUser: AdminUser = { id: "1", user: "bob", roles: [], authType: "SSO" };

const keycloak = { oidc_provider: "keycloak", oidc_issuer: "https://sso.example/realms/imx" };

async function openPage(source?: "taxii" | "sso", config: Record<string, string> = keycloak) {
  const admin = {
    getTaxiiUsers: vi.fn().mockResolvedValue([taxiiUser]),
    getSSOUsers: vi.fn().mockResolvedValue([ssoUser]),
    getAllUsers: vi.fn().mockResolvedValue([taxiiUser, ssoUser]),
    addUser: vi.fn(),
  };
  const component = new AdminUsersPageComponent(
    { show: vi.fn() } as unknown as AnnouncementService,
    admin as unknown as AdminService,
    {} as NgbModal,
    { getConfig: (field: string) => config[field] } as unknown as EnvService,
  );
  if (source) component.source = source;
  component.ngOnInit();
  await Promise.resolve();
  await Promise.resolve();
  const page = component as unknown as {
    users: AdminUser[];
    ssoAddUserUrl: string | null;
    addUser(): void;
  };
  return { admin, users: page.users, page };
}

describe("AdminUsersPageComponent", () => {
  it("lists only the TAXII server's users by default", async () => {
    const { admin, users } = await openPage();

    expect(users).toEqual([taxiiUser]);
    expect(admin.getSSOUsers).not.toHaveBeenCalled();
    expect(admin.getAllUsers).not.toHaveBeenCalled();
  });

  it("lists only the OIDC provider's users when opened for SSO", async () => {
    const { admin, users } = await openPage("sso");

    expect(users).toEqual([ssoUser]);
    expect(admin.getTaxiiUsers).not.toHaveBeenCalled();
    expect(admin.getAllUsers).not.toHaveBeenCalled();
  });
});

describe("AdminUsersPageComponent add button", () => {
  afterEach(() => vi.restoreAllMocks());

  it("opens the IMX user editor for a TAXII user", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { admin, page } = await openPage("taxii");

    page.addUser();

    expect(admin.addUser).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });

  it("opens Keycloak's add user page in a new tab for an SSO user", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { admin, page } = await openPage("sso");

    page.addUser();

    expect(open).toHaveBeenCalledWith(
      "https://sso.example/admin/imx/console/#/imx/users/add-user",
      "_blank",
    );
    expect(admin.addUser).not.toHaveBeenCalled();
  });

  it("has nowhere to send an SSO admin when the provider is not Keycloak", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { page } = await openPage("sso", {
      oidc_provider: "cognito",
      oidc_issuer: "https://cognito-idp.example/pool",
    });

    page.addUser();

    expect(page.ssoAddUserUrl).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });
});

describe("keycloakAddUserUrl", () => {
  it("builds the realm's admin console address from the issuer", () => {
    expect(keycloakAddUserUrl("https://sso.example/realms/TIE")).toBe(
      "https://sso.example/admin/TIE/console/#/TIE/users/add-user",
    );
    expect(keycloakAddUserUrl("https://sso.example/auth/realms/TIE/")).toBe(
      "https://sso.example/auth/admin/TIE/console/#/TIE/users/add-user",
    );
  });

  it("returns null for an issuer that is not a Keycloak realm", () => {
    expect(keycloakAddUserUrl("")).toBeNull();
    expect(keycloakAddUserUrl("https://cognito-idp.example/pool")).toBeNull();
  });
});
