import { MOCK_ENV_PROVIDER, MockStixService } from "@app/mockServices";
import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { AdminService } from "./admin.service";
import { StixService } from "../stix-service.service";

describe("AdminService role list", () => {
  let service: AdminService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        MOCK_ENV_PROVIDER,
        { provide: StixService, useClass: MockStixService },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(AdminService);
    http = TestBed.inject(HttpTestingController);
  });

  const taxiiRoles = () => http.expectOne((req) => req.url.endsWith("/admin/roles"));
  const ssoRoles = () => http.expectOne((req) => req.url.endsWith("/admin/sso-roles"));

  it("combines TAXII and OIDC roles without duplicates, A to Z", async () => {
    const roles = service.getAllRoles();
    taxiiRoles().flush(["imx-user", "Writers", "analysts"]);
    ssoRoles().flush(["imx-admin", "analysts", "reviewers"]);

    expect(await roles).toEqual(["analysts", "imx-admin", "imx-user", "reviewers", "Writers"]);
  });

  it("falls back to the TAXII roles when the OIDC provider cannot be read", async () => {
    const roles = service.getAllRoles();
    taxiiRoles().flush(["imx-user"]);
    ssoRoles().flush({ message: "forbidden" }, { status: 403, statusText: "Forbidden" });

    expect(await roles).toEqual(["imx-user"]);
  });

  it("fails when the TAXII server's roles cannot be read", async () => {
    const roles = service.getAllRoles();
    taxiiRoles().flush({ message: "down" }, { status: 500, statusText: "Server Error" });
    ssoRoles().flush([]);

    await expect(roles).rejects.toMatchObject({ status: 500 });
  });
});
