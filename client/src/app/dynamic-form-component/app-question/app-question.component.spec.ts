import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { MatAutocompleteModule } from "@angular/material/autocomplete";
import { MatDialogModule } from "@angular/material/dialog";
import { NoopAnimationsModule } from "@angular/platform-browser/animations";
import { DynamicFormComponent } from "../dynamic-form/dynamic-form.component";
import {
  FormsModule,
  ReactiveFormsModule,
  UntypedFormControl,
  UntypedFormGroup,
} from "@angular/forms";
import { ActivatedRoute } from "@angular/router";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { NgbModule } from "@ng-bootstrap/ng-bootstrap";
import { MockActivatedRoute, MockStixService } from "@app/mockServices";
import { StixService } from "@app/stix-service.service";
import { QuestionBase } from "../question-base";
import { DynamicFormQuestionComponent } from "./app-question.component";

describe("DynamicFormQuestionComponent", () => {
  let component: DynamicFormQuestionComponent;
  let fixture: ComponentFixture<DynamicFormQuestionComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [DynamicFormQuestionComponent],
      imports: [
        MatAutocompleteModule,
        MatDialogModule,
        NoopAnimationsModule,
        NgbModule,
        FormsModule,
        ReactiveFormsModule,
        FontAwesomeModule,
      ],
      providers: [
        MOCK_ENV_PROVIDER,
        { provide: DynamicFormComponent, useValue: { question_type: "url" } },
        {
          provide: StixService,
          useClass: MockStixService,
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
    fixture = TestBed.createComponent(DynamicFormQuestionComponent);
    component = fixture.componentInstance;
    component.form = new UntypedFormGroup({
      type: new UntypedFormControl("url"),
      value: new UntypedFormControl("https://example.test/"),
    });
    component.question = new QuestionBase<string>({
      key: "value",
      label: "Value",
      controlType: "textbox",
      type: "text",
      value: "https://example.test/",
    });
    component.displayName = "URL";
    window.history.replaceState({ data: {} }, "", window.location.href);
    fixture.detectChanges();
  });

  it("renders a text question with its existing form value", () => {
    expect(component).toBeTruthy();
    const input = fixture.nativeElement.querySelector("input#value") as HTMLInputElement;
    expect(input.value).toBe("https://example.test/");
  });

  it("defaults the selected time zone to the browser's zone", () => {
    component["stixService"].timezones = {};
    expect(component["selectedTimezone"]("first_seen")).toBe(component["browserTimezone"]);
  });

  describe("fixed-option pickers", () => {
    beforeEach(() => {
      component.question.options = [
        { key: "true", value: "True" },
        { key: "false", value: "False" },
      ];
    });

    it("stores a selected option as [key], the shape the models read", () => {
      component["selectOption"]("true");
      expect(component.form.get("value")?.value).toEqual(["true"]);
      expect(component["displayOption"](["true"])).toBe("True");
    });

    it("keeps a loaded [key] value on blur", () => {
      component.form.get("value")?.setValue(["false"]);
      component["clearInvalidOption"]();
      expect(component.form.get("value")?.value).toEqual(["false"]);
    });

    it("wraps an exactly typed key and clears unmatched text on blur", () => {
      component.form.get("value")?.setValue("true");
      component["clearInvalidOption"]();
      expect(component.form.get("value")?.value).toEqual(["true"]);

      component.form.get("value")?.setValue("tr");
      component["clearInvalidOption"]();
      expect(component.form.get("value")?.value).toBe("");
    });
  });

  it("selects the stored time zone once one is picked", () => {
    component["stixService"].timezones = {};
    component["updateTimezone"]("first_seen", "Asia/Tokyo");
    expect(component["selectedTimezone"]("first_seen")).toBe("Asia/Tokyo");
  });

  it("blocks letters in number inputs but not in text inputs", () => {
    const typed = (data: string) => new InputEvent("beforeinput", { data, cancelable: true });

    const letter = typed("a");
    component["blockNonNumeric"](letter);
    expect(letter.defaultPrevented).toBe(false);

    component.question.type = "number";
    const digit = typed("5");
    component["blockNonNumeric"](digit);
    expect(digit.defaultPrevented).toBe(false);

    const pasted = typed("12ab");
    component["blockNonNumeric"](pasted);
    expect(pasted.defaultPrevented).toBe(true);

    const decimal = typed(".");
    component["blockNonNumeric"](decimal);
    expect(decimal.defaultPrevented).toBe(false);

    component.question.key = "confidence";
    for (const data of [".", "e", "-"]) {
      const event = typed(data);
      component["blockNonNumeric"](event);
      expect(event.defaultPrevented).toBe(true);
    }
  });

  it("adds registry values without the draft's id, type, or extensions", () => {
    component["stixService"].modalObjectArray = [];
    Object.assign(component["currentModalObject"], {
      name: "Run",
      data: "C:\\evil.exe",
      data_type: "REG_SZ",
    });
    component["addModalObject"]("windows_value");
    expect(component["stixService"].modalObjectArray).toEqual([
      { name: "Run", data: "C:\\evil.exe", data_type: "REG_SZ" },
    ]);
  });
});
