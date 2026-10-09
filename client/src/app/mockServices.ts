import { StixService } from "./stix-service.service";
import { AuthService } from "./auth/auth.service";
import { QuestionControlService } from "./dynamic-form-component/question-control.service";
import { of } from "rxjs";
import { convertToParamMap } from "@angular/router";
import { Injectable } from "@angular/core";
import { Bundle } from "./models/bundle";
import { HttpClient, HttpResponse } from "@angular/common/http";
import { EnvService } from "./env-service/env.service";
import { db } from "./db.service";

/** An initialized API configuration for component fixtures, with no login requests. */
@Injectable()
export class MockEnvService extends EnvService {
  constructor(http: HttpClient) {
    super(http);
    Object.assign(this, {
      init: true,
      user: { username: "fixture-user", roles: ["imx-user", "imx-admin"] },
      config: {
        siteTitle: "DEVELOPMENT",
        env: "test",
        production: false,
        queryResultLimit: 100,
        default_identity: {
          id: "identity--b1160532-b8f3-4cfa-9b7d-423e253fbc59",
          type: "identity",
          name: "Fixture organization",
          identity_class: "organization",
        },
        additionalIdentities: [],
        customConfiguration: {
          analyst1: { enabled: false, apiRoot: "", collectionId: "" },
          cisa: { enabled: false, apiRoot: "", collectionId: "" },
          cisaAis: { enabled: false, apiRoot: "", collectionId: "" },
          sandbox: { enabled: false, apiRoot: "", collectionId: "" },
        },
        taxii_servers: ["default"],
        taxiiServer: {
          url: "https://taxii.example/",
          username: "fixture",
          password: "",
          apiVersion: "v2.1",
          required: [],
        },
        adminServer: { url: "https://taxii.example/", apiVersion: "v1.0" },
        aisTaxiiProxy: {
          url: "https://ais.example/",
          username: "fixture",
          password: "",
          roots: [],
          required: [],
        },
        tlp_config: {
          enabledTlpVersions: [{ value: "v2", label: "TLP 2.0" }],
          disabledTlpColors: [],
        },
        analyst1: { url: "https://analyst.example/" },
        decider: { url: "https://decider.example/" },
        kibana: { dashboard: "" },
      },
    });
    db.envService = this;
  }

  // Configuration and user data are seeded before any fixture subscribes to IndexedDB.
  // Resolve readiness without the production polling timer inside a DB transaction.
  override async wait(field: string): Promise<boolean> {
    if (this.getConfig(field) === undefined) {
      throw new Error(`Missing fixture configuration: ${field}`);
    }
    return true;
  }

  override async waitInit(): Promise<boolean> {
    return this.isInit();
  }

  override async waitUser(): Promise<boolean> {
    return this.isAuthenticated();
  }

  override async checkAuth(): Promise<boolean> {
    return true;
  }

  setUserRoles(roles: string[]): void {
    Object.assign(this, { user: { username: "fixture-user", roles } });
  }
}

export const MOCK_ENV_PROVIDER = { provide: EnvService, useClass: MockEnvService };

@Injectable({
  providedIn: "root",
})
export class MockStixService extends StixService {
  override getMarkingDefinition(): ReturnType<StixService["getMarkingDefinition"]> {
    return of(new HttpResponse({ body: { founds: [] } }));
  }

  override async getUnreadAlerts(): Promise<void> {
    this.unreadAlerts = 0;
    this.loadingAlerts = false;
  }

  override bundle: Bundle = {
    type: "bundle",
    id: "",
    objects: [
      {
        id: "identity--b1160532-b8f3-4cfa-9b7d-423e253fbc59",
        type: "identity",
      },
    ],
  };
}

@Injectable({
  providedIn: "root",
})
export class MockAuthService extends AuthService {}

@Injectable()
export class MockQuestionControlService extends QuestionControlService {}

export class MockActivatedRoute {
  public paramMap = of(
    convertToParamMap({
      testId: "test",
      anotherId: "d31e8b48-7309-4c83-9884-4142efdf7271",
    }),
  );

  queryParams = of({ abc: "testABC" });

  snapshot = { paramMap: convertToParamMap({ "component-id": "url" }) };
}

export const MockMatDialogData = {
  selectors: [],
  lang: "",
  marking_ref: "",
};
