import { vi } from "vitest";
import { db } from "./db.service";
import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { TestBed } from "@angular/core/testing";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { StixService } from "./stix-service.service";
import { TaxiiService } from "./taxii-service/taxii.service";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { FormsModule } from "@angular/forms";
import {
  HttpHeaders,
  provideHttpClient,
  withInterceptorsFromDi,
  withXhr,
} from "@angular/common/http";

describe("StixService", () => {
  let service: StixService;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [FontAwesomeModule, FormsModule],
      providers: [
        MOCK_ENV_PROVIDER,
        {
          provide: TaxiiService,
          useValue: { selectedTaxiiServer: "default" },
        },
        provideHttpClient(withXhr(), withInterceptorsFromDi()),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(StixService);
    const markingRequest = vi
      .spyOn(service, "getMarkingDefinition")
      .mockReturnValue(Promise.resolve({ founds: [], headers: new HttpHeaders() }));
    await db.open();
    await vi.waitFor(() => expect(markingRequest).toHaveBeenCalled());
  });

  it("should be created", () => {
    expect(service).toBeTruthy();
  });

  it("Taxii server should be default", () => {
    expect(service.taxiiServerType).toBe("default");
  });
});
