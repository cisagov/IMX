import { firstValueFrom } from "rxjs";
import type { SearchResult } from "../../../../types/api";
import type { AlertSubscription, AlertMutation } from "../../../../types/alerts";
import { Injectable } from "@angular/core";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { EnvService } from "@app/env-service/env.service";

@Injectable({
  providedIn: "root",
})
export class AlertSubsService {
  imxServerUrl = this.envService.imxServerUrl;
  headers = new HttpHeaders({
    "Content-Type": "application/json",
  });

  getPath = "/get-alert-subs";
  addPath = "/add-alert-sub";
  removePath = "/remove-alert-sub";

  constructor(
    private readonly httpClient: HttpClient,
    private readonly envService: EnvService,
  ) {}

  getAlertSubs(page: number, sortKey: string): Promise<SearchResult<AlertSubscription>> {
    const size = 15;
    return firstValueFrom(
      this.httpClient.get<SearchResult<AlertSubscription>>(
        `${this.imxServerUrl}${this.getPath}/${encodeURIComponent(sortKey)}/${(page - 1) * size}/${size}`,
        { headers: this.headers },
      ),
    );
  }

  addAlertSub(sub: AlertSubscription): Promise<AlertMutation> {
    return firstValueFrom(
      this.httpClient.post<AlertMutation>(`${this.imxServerUrl}${this.addPath}`, sub, {
        headers: this.headers,
      }),
    );
  }

  removeAlertSub(docID: string): Promise<AlertMutation> {
    return firstValueFrom(
      this.httpClient.post<AlertMutation>(
        `${this.imxServerUrl}${this.removePath}/${encodeURIComponent(docID)}`,
        {},
        { headers: this.headers },
      ),
    );
  }
}
