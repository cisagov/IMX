import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { NgbModule } from "@ng-bootstrap/ng-bootstrap";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { StringArrayComponent } from "./string-array.component";
import { MatDialogModule } from "@angular/material/dialog";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { StixService } from "../stix-service.service";
import { MockStixService } from "../mockServices";
import { FormsModule } from "@angular/forms";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

describe("StringArrayComponent", () => {
  let component: StringArrayComponent;
  let fixture: ComponentFixture<StringArrayComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [StringArrayComponent],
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
    fixture = TestBed.createComponent(StringArrayComponent);
    component = fixture.componentInstance;
    component.key = "labels";
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
