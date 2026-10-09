import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { AddComponentComponent } from "./add-component.component";
import { ActivatedRoute } from "@angular/router";
import { StixService } from "../stix-service.service";
import { RouterTestingModule } from "@angular/router/testing";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { MockActivatedRoute, MockMatDialogData, MockStixService } from "@app/mockServices";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { FormsModule, ReactiveFormsModule } from "@angular/forms";
import { DynamicFormComponent } from "../dynamic-form-component/dynamic-form/dynamic-form.component";
import { GranularMarkingsComponent } from "../granular-markings/granular-markings.component";
import { ExtensionsComponent } from "../extensions/extensions.component";
import { StringArrayComponent } from "../string-array/string-array.component";
import { MAT_DIALOG_DATA, MatDialog } from "@angular/material/dialog";
import { DynamicFormQuestionComponent } from "../dynamic-form-component/app-question/app-question.component";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";
import { vi } from "vitest";
import { db } from "../db.service";

describe("AddComponentComponent", () => {
  let component: AddComponentComponent;
  let fixture: ComponentFixture<AddComponentComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [
        AddComponentComponent,
        DynamicFormComponent,
        GranularMarkingsComponent,
        ExtensionsComponent,
        StringArrayComponent,
        DynamicFormQuestionComponent,
      ],
      imports: [RouterTestingModule, FontAwesomeModule, FormsModule, ReactiveFormsModule],
      providers: [
        MOCK_ENV_PROVIDER,
        {
          provide: ActivatedRoute,
          useClass: MockActivatedRoute,
        },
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
    window.history.replaceState({ data: {} }, "", window.location.href);
    vi.spyOn(db, "getItemBeingEdited").mockResolvedValue(undefined);
    fixture = TestBed.createComponent(AddComponentComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await vi.waitFor(() => expect(component.isLoading).toBe(false));
  });

  it("initializes a new URL editor from the route without a saved object", () => {
    expect(component).toBeTruthy();
    expect(component.componentId).toBe("url");
    expect(component.questions.some((question) => question.key === "url_value")).toBe(true);
  });
});
