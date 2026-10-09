import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { vi } from "vitest";
import { TaxiiService } from "./taxii-service/taxii.service";
import { TestBed } from "@angular/core/testing";
import { RouterTestingModule } from "@angular/router/testing";
import { AppComponent } from "./app.component";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { StixService } from "./stix-service.service";
import { MockStixService } from "@app/mockServices";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { FormsModule } from "@angular/forms";
import { NgxPaginationModule } from "ngx-pagination";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

describe("AppComponent", () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [AppComponent],
      imports: [RouterTestingModule, FontAwesomeModule, FormsModule, NgxPaginationModule],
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
    localStorage.removeItem("selectedTaxiiServer");
    vi.spyOn(TestBed.inject(TaxiiService), "connect").mockResolvedValue();
  });

  it("should create the app", () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it("loads the deployment title after initialization", async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    await app.ngOnInit();
    expect(Reflect.get(app, "siteTitle")).toEqual("DEVELOPMENT");
    expect(TestBed.inject(TaxiiService).connect).toHaveBeenCalledWith("default");
  });
});
