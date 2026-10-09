import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { lastValueFrom } from "rxjs";
import { EnvService } from "../env-service/env.service";

@Injectable({ providedIn: "root" })
export class LoggingService {
  constructor(
    private readonly http: HttpClient,
    private readonly envService: EnvService,
  ) {}

  async sendLog(url: string, log: unknown, target: string) {
    const options = this.envService.getImxServerHttpOptions(undefined);
    return lastValueFrom(this.http.post(url, { target, log }, options));
  }
}
