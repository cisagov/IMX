import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import {
  FormsModule,
  ReactiveFormsModule,
  UntypedFormBuilder,
  UntypedFormControl,
  UntypedFormGroup,
  Validators,
} from "@angular/forms";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { MatAutocompleteModule } from "@angular/material/autocomplete";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { MockStixService } from "@app/mockServices";
import { StixService } from "@app/stix-service.service";
import { ContentsDialogComponent } from "./contents-dialog.component";

describe("ContentsDialogComponent", () => {
  let component: ContentsDialogComponent;
  let fixture: ComponentFixture<ContentsDialogComponent>;
  const _formBuild: UntypedFormBuilder = new UntypedFormBuilder();

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ContentsDialogComponent],
      imports: [FormsModule, ReactiveFormsModule, MatAutocompleteModule, FontAwesomeModule],
      providers: [
        MOCK_ENV_PROVIDER,
        {
          provide: StixService,
          useClass: MockStixService,
        },
        NgbActiveModal,
        provideHttpClient(withXhr(), withInterceptorsFromDi()),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(ContentsDialogComponent);
    component = fixture.componentInstance;
    component.form = new UntypedFormGroup({
      object_ref: new UntypedFormControl("Test--", Validators.required),
    });
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
