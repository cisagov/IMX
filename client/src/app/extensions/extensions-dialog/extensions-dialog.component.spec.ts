import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { MatAutocompleteModule } from "@angular/material/autocomplete";
import { NoopAnimationsModule } from "@angular/platform-browser/animations";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { FormsModule } from "@angular/forms";
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from "@angular/material/dialog";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { NgbModule } from "@ng-bootstrap/ng-bootstrap";
import { MockMatDialogData, MockStixService } from "@app/mockServices";
import { StixService } from "@app/stix-service.service";
import { ExtensionsDialogComponent } from "./extensions-dialog.component";

describe("ExtensionsDialogComponent", () => {
  let component: ExtensionsDialogComponent;
  let fixture: ComponentFixture<ExtensionsDialogComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ExtensionsDialogComponent],
      imports: [
        MatAutocompleteModule,
        NoopAnimationsModule,
        NgbModule,
        MatDialogModule,
        FormsModule,
        FontAwesomeModule,
      ],
      providers: [
        MOCK_ENV_PROVIDER,
        {
          provide: StixService,
          useClass: MockStixService,
        },
        {
          provide: MatDialogRef,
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

  beforeEach(() => {
    fixture = TestBed.createComponent(ExtensionsDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
