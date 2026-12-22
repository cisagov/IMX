import { vi } from "vitest";
import { db } from "./db.service";
import { MOCK_ENV_PROVIDER } from "@app/mockServices";
import { TestBed } from "@angular/core/testing";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { StixService } from "./stix-service.service";
import { TaxiiService } from "./taxii-service/taxii.service";
import { TaxiiQueryService } from "./taxii-search/taxii-query.service";
import { lastValueFrom } from "rxjs";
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

  describe("TAXII search", () => {
    let queryStix: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      queryStix = vi
        .spyOn(TestBed.inject(TaxiiQueryService), "queryStix")
        .mockResolvedValue({ founds: [], headers: new HttpHeaders() });
    });

    it("checkId runs a global search for the id on the selected server", async () => {
      const resp = await lastValueFrom(service.checkId("indicator--1"));

      expect(resp.founds).toEqual([]);
      expect(queryStix).toHaveBeenCalledWith(
        {
          query: "/",
          globalSearchEnabled: true,
          global: { query: "id.keyword:indicator--1" },
          target: undefined,
        },
        expect.any(AbortSignal),
      );
    });

    it("checkDuplicates targets the Default server when asked", async () => {
      await lastValueFrom(
        service.checkDuplicates({ type: "ipv4-addr", id: "ipv4-addr--1", value: "1.2.3.4" }, true)!,
      );

      expect(queryStix.mock.calls[0][0]).toMatchObject({
        global: { query: "type.keyword:ipv4-addr AND (value.keyword:1.2.3.4)" },
        target: "default",
      });
    });

    it("unsubscribing aborts the request", () => {
      queryStix.mockReturnValue(new Promise(() => {}));

      service.checkId("indicator--1").subscribe().unsubscribe();

      expect((queryStix.mock.calls[0][1] as AbortSignal).aborted).toBe(true);
    });
  });
});
