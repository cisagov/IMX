import { firstValueFrom } from "rxjs";
import { toApiError } from "../types/api";
import type { StixObject } from "../types/stix";
import type {
  IndicatorClassification,
  MispIndicator,
  MispSearchResponse,
  MispSearchResult,
} from "../types/misp";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { EnvService } from "../env-service/env.service";

@Injectable({
  providedIn: "root",
})
export class MispService {
  constructor(
    private envService: EnvService,
    private httpClient: HttpClient,
  ) {}

  async searchMisp(indicators: MispIndicator[]): Promise<MispSearchResult[]> {
    const headers = new HttpHeaders().set("Content-Type", "application/json");
    const payload = {
      indicators: indicators,
    };
    try {
      const result = await firstValueFrom(
        this.httpClient.post<MispSearchResponse[]>(
          `${this.envService.imxServerUrl}/misp/search-event`,
          payload,
          { headers },
        ),
      );
      const events = new Map<string, MispSearchResult>();
      for (const match of result ?? []) {
        const event = match.misp?.Event;
        if (!event || event.id === undefined || event.id === null) continue;
        const eventId = String(event.id);
        const existing = events.get(eventId);
        if (existing) {
          if (
            match.value &&
            match.value !== existing.value &&
            !existing.additionalValues.some((item) => item.value === match.value)
          ) {
            existing.additionalValues.push({ value: match.value });
          }
          continue;
        }
        const stix = match.stix ?? { type: "bundle", objects: [] };
        events.set(eventId, {
          eventId,
          value: match.value ?? "",
          stix,
          misp: {
            ...event,
            id: event.id,
            Org: event.Org ?? { name: "" },
            Orgc: event.Orgc ?? { name: "" },
            Galaxy: event.Galaxy ?? [],
            Tag: event.Tag ?? [],
            Attribute: event.Attribute ?? [],
            Object: event.Object ?? [],
          },
          expanded: false,
          checked: false,
          selectAll: true,
          tab: "misp",
          additionalValues: [],
          checkedObjectsMap: new Map(
            stix.objects.map((object) => [object.id, { checked: true, object }]),
          ),
        });
      }
      return [...events.values()];
    } catch (error) {
      throw new Error(`Error encountered when searching MISP: ${toApiError(error).message}`, {
        cause: error,
      });
    }
  }

  async getMispServer() {
    const options = this.envService.getImxServerHttpOptions(undefined);
    return new Promise((resolve, reject) => {
      const url = `${this.envService.imxServerUrl}/misp/server`;
      this.httpClient.get(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err) => {
          return reject(err);
        },
      });
    });
  }

  async postMispServer(url: string, api: string) {
    const body = {
      url: url,
      api: api,
    };

    const options = this.envService.getImxServerHttpOptions(undefined);

    return new Promise((resolve, reject) => {
      const url = `${this.envService.imxServerUrl}/misp/server`;

      this.httpClient.post(url, body, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err) => {
          return reject(err);
        },
      });
    });
  }

  async exportMisp(url: string, api: string, json: any, report: string) {
    const body = {
      url: url,
      api: api,
      misp: json,
      report: report,
    };

    const options = this.envService.getImxServerHttpOptions(undefined);

    return new Promise((resolve, reject) => {
      const url = `${this.envService.imxServerUrl}/misp/export`;

      this.httpClient.post(url, body, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err) => {
          return reject(err);
        },
      });
    });
  }

  async deleteMispServer(docId: string) {
    const params = {
      doc_id: docId,
    };
    const options = this.envService.getImxServerHttpOptions(params);
    return new Promise((resolve, reject) => {
      const url = `${this.envService.imxServerUrl}/misp/server`;
      this.httpClient.delete(url, options).subscribe({
        next: (res) => {
          return resolve(res);
        },
        error: (err) => {
          return reject(err);
        },
      });
    });
  }

  validateAndClassifyInputs(text: string): IndicatorClassification {
    const ipv4Regex =
      /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    const ipv6Regex =
      /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$/;
    const sha1Regex = /^[a-fA-F0-9]{40}$/;
    const sha256Regex = /^[a-fA-F0-9]{64}$/;
    const md5Regex = /^[a-fA-F0-9]{32}$/;
    const cidrRegex = /\/\d{1,3}$/;

    const ips: string[] = [];
    const ipv4: string[] = [];
    const ipv6: string[] = [];
    const sha1: string[] = [];
    const sha256: string[] = [];
    const md5: string[] = [];
    const invalid: string[] = [];
    const cidr: string[] = [];

    const lines = text.split(/\r?\n/);

    lines.forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      const defanged = trimmed.replace(/\[\.?\]/g, ".").replace(/\[|\]/g, "");

      if (cidrRegex.test(defanged)) {
        cidr.push(trimmed);
      } else if (ipv4Regex.test(defanged)) {
        ips.push(defanged);
        ipv4.push(defanged);
      } else if (ipv6Regex.test(defanged)) {
        ips.push(defanged);
        ipv6.push(defanged);
      } else if (sha1Regex.test(defanged)) {
        sha1.push(defanged);
      } else if (sha256Regex.test(defanged)) {
        sha256.push(defanged);
      } else if (md5Regex.test(defanged)) {
        md5.push(defanged);
      } else {
        invalid.push(trimmed);
      }
    });

    const uniqueIps = [...new Set(ips)];
    const uniqueIpv4 = [...new Set(ipv4)];
    const uniqueIpv6 = [...new Set(ipv6)];
    const uniqueSha1 = [...new Set(sha1)];
    const uniqueSha256 = [...new Set(sha256)];
    const uniqueMd5 = [...new Set(md5)];
    const hasMixed =
      uniqueIps.length > 0 &&
      (uniqueSha1.length > 0 || uniqueSha256.length > 0 || uniqueMd5.length > 0);

    return {
      ips: uniqueIps,
      ipv4: uniqueIpv4,
      ipv6: uniqueIpv6,
      sha1: uniqueSha1,
      sha256: uniqueSha256,
      md5: uniqueMd5,
      invalid,
      cidr,
      hasMixed,
    };
  }

  mapClassification(classification: IndicatorClassification): MispIndicator[] {
    const indicators: MispIndicator[] = [];

    classification.sha1.forEach((sha1) => indicators.push({ value: sha1, type: "sha1" }));
    classification.sha256.forEach((sha256) => indicators.push({ value: sha256, type: "sha256" }));
    classification.md5.forEach((md5) => indicators.push({ value: md5, type: "md5" }));
    classification.ipv4.forEach((ipv4) => indicators.push({ value: ipv4 }));
    classification.ipv6.forEach((ipv6) => indicators.push({ value: ipv6 }));

    return indicators;
  }

  buildIndicatorString(component: StixObject) {
    let indicators = "";
    if (component.type === "file") {
      for (const prop in component.hashes) {
        if (indicators) indicators += "\n";

        indicators += component.hashes[prop];
      }
    } else {
      if (indicators) indicators += "\n";

      indicators += component.value ?? "";
    }

    return indicators;
  }
}
