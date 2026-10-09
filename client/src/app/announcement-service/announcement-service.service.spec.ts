import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { TestBed } from "@angular/core/testing";

import { AnnouncementService } from "./announcement-service.service";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { StixService } from "../stix-service.service";
import { MockStixService } from "@app/mockServices";
import { FormsModule } from "@angular/forms";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";

describe("AnnouncementService", () => {
  let service: AnnouncementService;

  beforeEach(() => {
    TestBed.configureTestingModule({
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
    });
    service = TestBed.inject(AnnouncementService);
  });

  it("should be created", () => {
    expect(service).toBeTruthy();
  });
});
