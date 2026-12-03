import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import {
  FormsModule,
  ReactiveFormsModule,
  UntypedFormControl,
  UntypedFormGroup,
} from "@angular/forms";
import { ActivatedRoute } from "@angular/router";
import { RouterTestingModule } from "@angular/router/testing";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { MockActivatedRoute, MockQuestionControlService, MockStixService } from "@app/mockServices";
import { StixService } from "@app/stix-service.service";
import { QuestionControlService } from "../question-control.service";
import { DynamicFormComponent } from "./dynamic-form.component";
import { TextboxQuestion } from "../question-types/question-textbox";
import { StringArrayQuestion } from "../question-types/question-string-array";

describe("DynamicFormComponent", () => {
  let component: DynamicFormComponent;
  let fixture: ComponentFixture<DynamicFormComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [DynamicFormComponent],
      imports: [RouterTestingModule, FormsModule, FontAwesomeModule, ReactiveFormsModule],
      providers: [
        MOCK_ENV_PROVIDER,
        {
          provide: StixService,
          useClass: MockStixService,
        },
        {
          provide: QuestionControlService,
          useClass: MockQuestionControlService,
        },
        {
          provide: ActivatedRoute,
          useClass: MockActivatedRoute,
        },
        provideHttpClient(withXhr(), withInterceptorsFromDi()),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(DynamicFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it("points identity name selectors at the identity contact extension", () => {
    const ext = "extensions.extension-definition--66e2492a-bbd3-4be6-88f5-cc91a017a498";
    component.questions = [
      new TextboxQuestion({ key: "type", value: "identity" }),
      new TextboxQuestion({ key: "id", value: "identity--one" }),
      new TextboxQuestion({ key: "name", value: "Jane Doe" }),
      new TextboxQuestion({ key: "first_name", value: "Jane" }),
      new StringArrayQuestion({ key: "websites" }),
    ];
    component["form"] = new UntypedFormGroup({
      type: new UntypedFormControl("identity"),
      id: new UntypedFormControl("identity--one"),
      name: new UntypedFormControl("Jane Doe"),
      first_name: new UntypedFormControl("Jane"),
    });
    const stixService = TestBed.inject(StixService);
    Object.assign(stixService, {
      objectMarkingReferences: [],
      stringArrays: new Map([["websites", ["https://example.test"]]]),
      externalReferences: [],
      extensions: [],
      contents: [],
      modalObjectArray: [],
    });

    component.isAddEnabled();

    expect(stixService.granularMarkingSelectors).toEqual(
      expect.arrayContaining([
        "name",
        `${ext}.first_name`,
        `${ext}.websites`,
        `${ext}.websites.[0]`,
      ]),
    );
    expect(stixService.granularMarkingSelectors).not.toContain("first_name");
    expect(stixService.granularMarkingSelectors).not.toContain("websites");
  });
});
