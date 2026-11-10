import { lastValueFrom, type Observable } from "rxjs";
import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { EnvService } from "../env-service/env.service";
import { serverErrorMessage, toApiError } from "../types/api";
import type {
  AnalystBundle,
  AnalystEvidence,
  AnalystEvidencePackage,
  AnalystEvidenceSearchResponse,
  AnalystIndicatorId,
  AnalystThreatActor,
} from "../types/analyst1";

const SEARCH_PAGE_SIZE = 10;

@Injectable({
  providedIn: "root",
})
export class Analyst1Service {
  constructor(
    private readonly envService: EnvService,
    private readonly httpClient: HttpClient,
  ) {}

  /** Returns an Observable so that the dialog can cancel a search in progress. */
  public searchEvidence(
    searchTerm: string,
    page?: number,
  ): Observable<AnalystEvidenceSearchResponse> {
    const params: Record<string, string | number> = {
      search_term: searchTerm,
      page_size: SEARCH_PAGE_SIZE,
    };
    if (page !== undefined) params["page"] = page;
    return this.httpClient.get<AnalystEvidenceSearchResponse>(
      this.analyst1Url("evidence"),
      this.envService.getImxServerHttpOptions(params),
    );
  }

  /** Returns an Observable so that the dialog can cancel a search in progress. */
  public getEvidence(evidenceId: string): Observable<AnalystEvidence> {
    return this.httpClient.get<AnalystEvidence>(
      this.analyst1Url(`evidence/${encodeURIComponent(evidenceId)}`),
      this.envService.getImxServerHttpOptions(undefined),
    );
  }

  public getEvidenceStix(evidenceId: string): Promise<AnalystBundle> {
    return lastValueFrom(
      this.httpClient.get<AnalystBundle>(
        this.analyst1Url(`evidence/${encodeURIComponent(evidenceId)}/stix`),
        this.envService.getImxServerHttpOptions(undefined),
      ),
    );
  }

  public getThreatActor(actorId: string): Promise<AnalystThreatActor> {
    return lastValueFrom(
      this.httpClient.get<AnalystThreatActor>(
        this.analyst1Url(`actor/${encodeURIComponent(actorId)}`),
        this.envService.getImxServerHttpOptions(undefined),
      ),
    );
  }

  /** All indicator IDs for an evidence package; the IMX server walks Analyst1's pages. */
  public async getIndicatorIds(evidenceId: string): Promise<AnalystIndicatorId[]> {
    try {
      const resp = await lastValueFrom(
        this.httpClient.get<AnalystIndicatorId[]>(
          this.analyst1Url(`evidence/${encodeURIComponent(evidenceId)}/indicators`),
          this.envService.getImxServerHttpOptions(undefined),
        ),
      );
      return Array.isArray(resp) ? resp : [];
    } catch (err) {
      console.error(err);
      return [];
    }
  }

  /** Generates STIX 1.1 XML, rejecting with the reason given by the server. */
  public async getStixOne(evidencePackage: AnalystEvidencePackage): Promise<string> {
    try {
      await this.envService.checkAuth("/bundle");

      return await lastValueFrom(
        this.httpClient.post(this.analyst1Url("stix-one"), evidencePackage, {
          ...this.envService.getImxServerHttpOptions(undefined),
          responseType: "text",
        }),
      );
    } catch (err) {
      throw new Error(serverErrorMessage(err) ?? toApiError(err).message);
    }
  }

  /** Analyst1 is reached only through the IMX server, which holds the credentials. */
  private analyst1Url(path: string): string {
    return `${this.envService.imxServerUrl}/a1/${path}`;
  }
}
