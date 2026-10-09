import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { EnvService } from "../env-service/env.service";
import { HomeComponent } from "./home.component";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { FormsModule } from "@angular/forms";
import { MockEnvService, MockStixService } from "../mockServices";
import { StixService } from "../stix-service.service";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

describe("HomeComponent", () => {
  let component: HomeComponent;
  let fixture: ComponentFixture<HomeComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [HomeComponent],
      imports: [FontAwesomeModule, FormsModule],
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
    localStorage.removeItem("isGuided");
    fixture = TestBed.createComponent(HomeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it("recognizes the administrator role from the initialized environment", () => {
    expect(component.isAdmin).toBe(true);
  });

  it("does not grant admin access to an ordinary user", () => {
    const env = TestBed.inject(EnvService) as MockEnvService;
    env.setUserRoles(["imx-user"]);
    component.ngOnInit();
    expect(component.isAdmin).toBe(false);
  });
});
