import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import { EnvService } from "../env-service/env.service";
import type { MispEvent, StixBundle, StixToMispRequest } from "../types/misp";

@Injectable({ providedIn: "root" })
export class MispStixService {
  constructor(
    private readonly httpClient: HttpClient,
    private readonly envService: EnvService,
  ) {}

  async mispToStix(text: string): Promise<StixBundle> {
    const body: unknown = JSON.parse(text);
    return firstValueFrom(
      this.httpClient.post<StixBundle>(
        `${this.envService.imxServerUrl}/misp-to-stix`,
        body,
        this.envService.getImxServerHttpOptions(undefined),
      ),
    );
  }

  stixToMisp(data: StixToMispRequest): Promise<MispEvent> {
    return firstValueFrom(
      this.httpClient.post<MispEvent>(
        `${this.envService.imxServerUrl}/stix-to-misp`,
        data,
        this.envService.getImxServerHttpOptions(undefined),
      ),
    );
  }
}
