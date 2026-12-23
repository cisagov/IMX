import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { MockStixService } from "@app/mockServices";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { AdminApiRootComponent } from "./admin-api-root.component";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { NgbModule } from "@ng-bootstrap/ng-bootstrap";
import { StixService } from "../stix-service.service";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { FormsModule } from "@angular/forms";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

describe("AdminApiRootComponent", () => {
  let component: AdminApiRootComponent;
  let fixture: ComponentFixture<AdminApiRootComponent>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [AdminApiRootComponent],
      imports: [NgbModule, FontAwesomeModule, FormsModule],
      providers: [
        MOCK_ENV_PROVIDER,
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
    fixture = TestBed.createComponent(AdminApiRootComponent);
    component = fixture.componentInstance;
    component.apiRootInput = {};
    component.apiRootCollectionsInput = { fragment: "", collections: [] };
    component.collectionsForAllApiRoots = [];
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it("keeps the Pass or Fail selection of a check that is unticked and ticked again", async () => {
    const el = (selector: string) => fixture.nativeElement.querySelector(selector);
    const toggle = async () => {
      el("#check-0").click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el("#fail-0").checked).toBe(true);

    await toggle();
    expect(el("#fail-0").disabled).toBe(true);
    expect(el("#fail-0").checked).toBe(true);

    await toggle();
    expect(el("#fail-0").disabled).toBe(false);
    expect(el("#fail-0").checked).toBe(true);
  });

  it("marks the versions field invalid when the last version is removed", () => {
    const el = (selector: string) => fixture.nativeElement.querySelector(selector);
    expect(el("#api-root-version-error")).toBeNull();

    el("#api-root-version-remove-btn-0").click();
    fixture.detectChanges();

    expect(el("#api-root-version-error")).not.toBeNull();
    expect(el("#api-root-version-input").classList).toContain("is-invalid");
  });

  describe("base URL", () => {
    const el = (selector: string) => fixture.nativeElement.querySelector(selector);

    function type(selector: string, value: string) {
      const input: HTMLInputElement = el(selector);
      input.value = value;
      input.dispatchEvent(new Event("input"));
      input.dispatchEvent(new Event("change"));
      fixture.detectChanges();
    }

    it("allows saving when it has lowercase letters, numbers and hyphens only", () => {
      type("#adminRootInput", "my-root-2");
      type("#api-root-title-input", "My Root");

      expect(el("#api-root-fragment-error")).toBeNull();
      expect(el("#adminRootInput").classList).not.toContain("is-invalid");
      expect(el("#api-root-save-btn").disabled).toBe(false);
    });

    it.each(["my root", "my_root", "my.root", "my-root ", "racine-é", "a/b", "My-Root", "ROOT"])(
      "rejects %j",
      (fragment) => {
        type("#adminRootInput", fragment);
        type("#api-root-title-input", "My Root");

        expect(el("#api-root-fragment-error")).not.toBeNull();
        expect(el("#adminRootInput").classList).toContain("is-invalid");
        expect(el("#api-root-save-btn").disabled).toBe(true);
      },
    );

    it("does not report the empty field as invalid characters", () => {
      type("#api-root-title-input", "My Root");

      expect(el("#adminRootInput").value).toBe("");
      expect(el("#adminRootInput").placeholder).toBe("Base URL");
      expect(el("#api-root-fragment-error")).toBeNull();
      expect(el("#api-root-save-btn").disabled).toBe(true);
    });

    it("does not restrict the title", () => {
      type("#adminRootInput", "my-root");
      type("#api-root-title-input", "My Root: v2_test");

      expect(el("#api-root-save-btn").disabled).toBe(false);
    });
  });
});

describe("AdminApiRootComponent editing an existing API root", () => {
  let fixture: ComponentFixture<AdminApiRootComponent>;
  const el = (selector: string) => fixture.nativeElement.querySelector(selector);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [AdminApiRootComponent],
      imports: [NgbModule, FontAwesomeModule, FormsModule],
      providers: [
        MOCK_ENV_PROVIDER,
        { provide: StixService, useClass: MockStixService },
        provideHttpClient(withXhr(), withInterceptorsFromDi()),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminApiRootComponent);
    fixture.componentInstance.apiRootInput = {
      fragment: "legacy_root",
      apiRoot: {
        title: "Legacy Root",
        description: "",
        versions: ["application/taxii+json;version=2.1"],
        max_content_length: 1048576,
      },
      rws: [],
    };
    fixture.componentInstance.apiRootCollectionsInput = {
      fragment: "legacy_root",
      collections: [],
    };
    fixture.componentInstance.collectionsForAllApiRoots = [];
    fixture.detectChanges();
  });

  it("keeps a root whose base URL predates the rule saveable", () => {
    expect(el("#adminRootInput")).toBeNull();
    expect(el("#api-root-fragment-error")).toBeNull();
    expect(el("#api-root-save-btn").disabled).toBe(false);
  });
});
