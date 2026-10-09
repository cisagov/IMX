import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { NgbModule } from "@ng-bootstrap/ng-bootstrap";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { GranularMarkingsComponent } from "./granular-markings.component";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { MatDialogModule } from "@angular/material/dialog";
import { StixService } from "../stix-service.service";
import { MockStixService } from "../mockServices";
import { FormsModule } from "@angular/forms";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

describe("GranularMarkingsComponent", () => {
  let component: GranularMarkingsComponent;
  let fixture: ComponentFixture<GranularMarkingsComponent>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [GranularMarkingsComponent],
      imports: [NgbModule, MatDialogModule, FormsModule, FontAwesomeModule],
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
    fixture = TestBed.createComponent(GranularMarkingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
