import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { firstValueFrom, map } from "rxjs";
import { EnvService } from "@app/env-service/env.service";
import type { SearchResult } from "../../../../types/api";
import type { Alert, AlertHit } from "../../../../types/alerts";

@Injectable({ providedIn: "root" })
export class AlertService {
  constructor(
    private readonly httpClient: HttpClient,
    private readonly envService: EnvService,
  ) {}

  getAlerts(page: number, sortKey: string): Promise<SearchResult<Alert>> {
    const options = this.envService.getImxServerHttpOptions({
      sort_key: sortKey,
      from_: (page - 1) * 15,
      size: 15,
    });
    return firstValueFrom(
      this.httpClient.get<SearchResult<Alert>>(`${this.envService.imxServerUrl}/alerts`, options),
    );
  }

  getUnreadAlerts(): Promise<SearchResult<Alert>> {
    const options = this.envService.getImxServerHttpOptions(undefined);
    return firstValueFrom(
      this.httpClient
        .get<{ hits: SearchResult<Alert> }>(
          `${this.envService.imxServerUrl}/alerts/unread`,
          options,
        )
        .pipe(map((response) => response.hits)),
    );
  }

  getStatus(alert: { _id: string }): Promise<unknown> {
    const options = this.envService.getImxServerHttpOptions(undefined);
    return firstValueFrom(
      this.httpClient.post(`${this.envService.imxServerUrl}/alerts/status`, alert, options),
    );
  }

  updateAlert(alert: AlertHit): Promise<unknown> {
    const options = this.envService.getImxServerHttpOptions(undefined);
    return firstValueFrom(
      this.httpClient.put(
        `${this.envService.imxServerUrl}/alerts`,
        { doc: alert._source, doc_id: alert._id },
        options,
      ),
    );
  }
}
