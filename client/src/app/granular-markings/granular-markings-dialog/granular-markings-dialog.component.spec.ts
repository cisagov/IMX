import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { GranularMarkingsDialogComponent } from "./granular-markings-dialog.component";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { StixService } from "@app/stix-service.service";
import { MockMatDialogData, MockStixService } from "@app/mockServices";
import { MAT_DIALOG_DATA, MatDialogRef } from "@angular/material/dialog";
import { FormsModule } from "@angular/forms";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

describe("GranularMarkingsDialogComponent", () => {
  let component: GranularMarkingsDialogComponent;
  let fixture: ComponentFixture<GranularMarkingsDialogComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [GranularMarkingsDialogComponent],
      imports: [FormsModule, FontAwesomeModule],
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
    fixture = TestBed.createComponent(GranularMarkingsDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
