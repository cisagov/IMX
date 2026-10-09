import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { vi } from "vitest";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { GuidedComponent } from "./guided.component";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { NgbModule } from "@ng-bootstrap/ng-bootstrap";
import { StixService } from "../stix-service.service";
import { MockMatDialogData, MockStixService } from "../mockServices";
import { StringArrayComponent } from "../string-array/string-array.component";
import { FormsModule } from "@angular/forms";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { GuidedMenuComponent } from "../guided-menu/guided-menu.component";
import { BundleComponent } from "../bundle/bundle.component";
import { RouterTestingModule } from "@angular/router/testing";
import { MessagesComponent } from "../query-stix/messages/messages.component";
import { MAT_DIALOG_DATA, MatDialog } from "@angular/material/dialog";
import { Component } from "@angular/core";
import { BundleTypeFilter } from "../bundle-type-filter.pipe";
import { NgxPaginationModule } from "ngx-pagination";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

// The embedded navigation shell has its own bootstrap tests.
@Component({ selector: "app-root", template: "", standalone: false })
class AppShellStub {}

describe("GuidedComponent", () => {
  let component: GuidedComponent;
  let fixture: ComponentFixture<GuidedComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [
        GuidedComponent,
        GuidedMenuComponent,
        BundleComponent,
        MessagesComponent,
        BundleTypeFilter,
        StringArrayComponent,
        AppShellStub,
      ],
      imports: [
        NgbModule,
        FormsModule,
        FontAwesomeModule,
        RouterTestingModule,
        NgxPaginationModule,
      ],
      providers: [
        MOCK_ENV_PROVIDER,
        {
          provide: StixService,
          useClass: MockStixService,
        },
        {
          provide: MatDialog,
          useValue: {},
        },
        {
          provide: MAT_DIALOG_DATA,
          useValue: MockMatDialogData,
        },
        provideHttpClient(withXhr(), withInterceptorsFromDi()),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
  });

  beforeEach(async () => {
    vi.spyOn(TestBed.inject(StixService), "refreshTaxiiUrls").mockResolvedValue(undefined);
    fixture = TestBed.createComponent(GuidedComponent);
    component = fixture.componentInstance;
    component.menuSelection = "indicator-type-1";
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it("initializes the editor with its marking controls, bundle and navigation menu", () => {
    expect(component).toBeTruthy();
    expect(component.objectMarking).toBeInstanceOf(StringArrayComponent);
    expect(component.guidedBundle).toBeInstanceOf(BundleComponent);
    expect(fixture.nativeElement.querySelector("app-guided-menu")).not.toBeNull();
  });
});
