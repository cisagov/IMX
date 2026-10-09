import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { MatAutocompleteModule } from "@angular/material/autocomplete";
import { NoopAnimationsModule } from "@angular/platform-browser/animations";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { StringArrayDialogComponent } from "./string-array-dialog.component";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { MAT_DIALOG_DATA, MatDialogRef } from "@angular/material/dialog";
import { MockMatDialogData, MockStixService } from "@app/mockServices";
import { StixService } from "@app/stix-service.service";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { FormsModule, ReactiveFormsModule } from "@angular/forms";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

describe("StringArrayDialogComponent", () => {
  let component: StringArrayDialogComponent;
  let fixture: ComponentFixture<StringArrayDialogComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [StringArrayDialogComponent],
      imports: [
        MatAutocompleteModule,
        NoopAnimationsModule,
        FontAwesomeModule,
        FormsModule,
        ReactiveFormsModule,
      ],
      providers: [
        MOCK_ENV_PROVIDER,
        {
          provide: MatDialogRef,
          useValue: {},
        },
        {
          provide: StixService,
          useClass: MockStixService,
        },
        {
          provide: MAT_DIALOG_DATA,
          useValue: { ...MockMatDialogData, refs: [], validator: "" },
        },
        provideHttpClient(withXhr(), withInterceptorsFromDi()),
        provideHttpClientTesting(),
      ],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(StringArrayDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
