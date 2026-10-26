import { Injectable } from "@angular/core";
import { EnvService } from "@app/env-service/env.service";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { VtApiResponse } from "../vt-dialog.types";

@Injectable({
  providedIn: "root",
})
export class VtSearchService {
  private readonly imxServerUrl = this.envService.imxServerUrl;
  private headers = new HttpHeaders({});

  private readonly getHashPath = "/get-hash";
  private readonly getHashTtpPath = "/get-hash-ttp";
  private readonly getIpPath = "/get-ip";
  private readonly getIpResolutionsPath = "/get-ip-resolutions";
  private readonly getIpCommunicatingFilesPath = "/get-ip-communicating-files";
  private readonly getIpReferrerFilesPath = "/get-ip-referrer-files";
  private readonly getIpHistoricalWhoisPath = "/get-ip-historical-whois";
  private readonly getIpHistoricalSslCertsPath = "/get-ip-historical-ssl-certs";
  private readonly getSigmaRulePath = "/get-sigma-rule";
  private readonly getDomainPath = "/get-domain";
  private readonly getDomainResolutionsPath = "/get-domain-resolutions";
  private readonly getDomainCommunicatingFilesPath = "/get-domain-communicating-files";
  private readonly getDomainReferrerFilesPath = "/get-domain-referrer-files";
  private readonly getDomainSubdomainsPath = "/get-domain-subdomains";
  private readonly getDomainHistoricalWhoisPath = "/get-domain-historical-whois";
  private readonly getDomainHistoricalSslCertsPath = "/get-domain-historical-ssl-certs";
  private readonly getUrlPath = "/get-url";

  constructor(
    private readonly httpClient: HttpClient,
    private readonly envService: EnvService,
  ) {}

  public async postVtHashSearch(text: string) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body = {
      hash: text,
    };

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getHashPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            // Check if this is a 404 (hash not found) or other error
            if (error.status === 404) {
              // Resolve with a structured error response instead of rejecting
              resolve({
                message: "Hash not found in VirusTotal",
                status: 404,
                data: null,
              });
            } else {
              // For other errors, reject so it gets caught properly
              reject(error);
            }
          },
        });
    });
  }

  public async postVtHashTtpSearch(text: string) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body = {
      hash: text,
    };

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getHashTtpPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            // Check if this is a 404 (hash not found) or other error
            if (error.status === 404) {
              // Resolve with a structured error response
              resolve({
                message: "TTP data not found in VirusTotal",
                status: 404,
                data: null,
              });
            } else {
              // For other errors, reject
              reject(error);
            }
          },
        });
    });
  }

  public async postVtIpSearch(ip: string) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body = {
      ip: ip,
    };

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getIpPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({
                message: "IP not found in VirusTotal",
                status: 404,
                data: null,
              });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtIpResolutions(ip: string, limit: number = 40, cursor: string | null = null) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body: { ip: string; limit: number; cursor?: string } = {
      ip: ip,
      limit: limit,
    };

    if (cursor) {
      body.cursor = cursor;
    }

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getIpResolutionsPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({
                message: "No resolutions found for this IP",
                status: 404,
                data: null,
              });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtIpCommunicatingFiles(
    ip: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body: { ip: string; limit: number; cursor?: string } = {
      ip: ip,
      limit: limit,
    };

    if (cursor) {
      body.cursor = cursor;
    }

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getIpCommunicatingFilesPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({
                message: "No communicating files found for this IP",
                status: 404,
                data: null,
              });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtIpHistoricalSslCerts(
    ip: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body: { ip: string; limit: number; cursor?: string } = {
      ip: ip,
      limit: limit,
    };

    if (cursor) {
      body.cursor = cursor;
    }

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getIpHistoricalSslCertsPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({
                message: "No historical SSL certificates found for this IP",
                status: 404,
                data: null,
              });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtIpHistoricalWhois(
    ip: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body: { ip: string; limit: number; cursor?: string } = {
      ip: ip,
      limit: limit,
    };

    if (cursor) {
      body.cursor = cursor;
    }

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getIpHistoricalWhoisPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({
                message: "No historical WHOIS data found for this IP",
                status: 404,
                data: null,
              });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postGetSigmaRule(ruleId: string) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body = { ruleId: ruleId };

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getSigmaRulePath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({ message: "Sigma rule not found", status: 404, data: null });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtIpReferrerFiles(ip: string, limit: number = 40, cursor: string | null = null) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body: { ip: string; limit: number; cursor?: string } = {
      ip: ip,
      limit: limit,
    };

    if (cursor) {
      body.cursor = cursor;
    }

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getIpReferrerFilesPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({
                message: "No referrer files found for this IP",
                status: 404,
                data: null,
              });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtDomainSearch(domain: string) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body = { domain: domain };

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getDomainPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({ message: "Domain not found in VirusTotal", status: 404, data: null });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtUrlSearch(url: string) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body = { url: url };

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getUrlPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({ message: "URL not found in VirusTotal", status: 404, data: null });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  private readonly getUrlServingIpPath = "/get-url-serving-ip";

  public async postVtUrlServingIp(url: string) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body = { url: url };

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getUrlServingIpPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404 || error.status === 403) {
              resolve({
                message: "No serving IP available for this URL",
                status: error.status,
                data: null,
              });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtDomainResolutions(
    domain: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body: { domain: string; limit: number; cursor?: string } = { domain: domain, limit: limit };
    if (cursor) {
      body.cursor = cursor;
    }

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getDomainResolutionsPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({ message: "No resolutions found for this domain", status: 404, data: null });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtDomainCommunicatingFiles(
    domain: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body: { domain: string; limit: number; cursor?: string } = { domain: domain, limit: limit };
    if (cursor) {
      body.cursor = cursor;
    }

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getDomainCommunicatingFilesPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({
                message: "No communicating files found for this domain",
                status: 404,
                data: null,
              });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtDomainReferrerFiles(
    domain: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body: { domain: string; limit: number; cursor?: string } = { domain: domain, limit: limit };
    if (cursor) {
      body.cursor = cursor;
    }

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getDomainReferrerFilesPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({
                message: "No referrer files found for this domain",
                status: 404,
                data: null,
              });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtDomainSubdomains(
    domain: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body: { domain: string; limit: number; cursor?: string } = { domain: domain, limit: limit };
    if (cursor) {
      body.cursor = cursor;
    }

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getDomainSubdomainsPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({ message: "No subdomains found for this domain", status: 404, data: null });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtDomainHistoricalWhois(
    domain: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body: { domain: string; limit: number; cursor?: string } = { domain: domain, limit: limit };
    if (cursor) {
      body.cursor = cursor;
    }

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getDomainHistoricalWhoisPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({
                message: "No historical WHOIS data found for this domain",
                status: 404,
                data: null,
              });
            } else {
              reject(error);
            }
          },
        });
    });
  }

  public async postVtDomainHistoricalSslCerts(
    domain: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body: { domain: string; limit: number; cursor?: string } = { domain: domain, limit: limit };
    if (cursor) {
      body.cursor = cursor;
    }

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .post<VtApiResponse>(`${this.imxServerUrl}${this.getDomainHistoricalSslCertsPath}`, body, {
          headers: this.headers,
        })
        .subscribe({
          next: (data) => resolve(data),
          error: (error) => {
            if (error.status === 404) {
              resolve({
                message: "No historical SSL certificates found for this domain",
                status: 404,
                data: null,
              });
            } else {
              reject(error);
            }
          },
        });
    });
  }
}
