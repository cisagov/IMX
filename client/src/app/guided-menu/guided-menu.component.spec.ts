import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { GuidedMenuComponent } from "./guided-menu.component";
import { FormsModule } from "@angular/forms";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { MockStixService } from "../mockServices";
import { StixService } from "../stix-service.service";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

describe("GuidedMenuComponent", () => {
  let component: GuidedMenuComponent;
  let fixture: ComponentFixture<GuidedMenuComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [GuidedMenuComponent],
      imports: [FormsModule, FontAwesomeModule],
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
    fixture = TestBed.createComponent(GuidedMenuComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
