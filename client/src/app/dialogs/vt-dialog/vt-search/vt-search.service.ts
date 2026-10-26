import { Injectable } from "@angular/core";
import { EnvService } from "@app/env-service/env.service";
import { HttpClient } from "@angular/common/http";
import { VtApiResponse } from "../vt-dialog.types";

@Injectable({
  providedIn: "root",
})
export class VtSearchService {
  private readonly imxServerUrl = this.envService.imxServerUrl;

  private readonly hashPath = "/vt/hash";
  private readonly hashTtpPath = "/vt/hash-ttp";
  private readonly ipPath = "/vt/ip";
  private readonly ipResolutionsPath = "/vt/ip-resolutions";
  private readonly ipCommunicatingFilesPath = "/vt/ip-communicating-files";
  private readonly ipReferrerFilesPath = "/vt/ip-referrer-files";
  private readonly ipHistoricalWhoisPath = "/vt/ip-historical-whois";
  private readonly ipHistoricalSslCertsPath = "/vt/ip-historical-ssl-certs";
  private readonly sigmaRulePath = "/vt/sigma-rule";
  private readonly domainPath = "/vt/domain";
  private readonly domainResolutionsPath = "/vt/domain-resolutions";
  private readonly domainCommunicatingFilesPath = "/vt/domain-communicating-files";
  private readonly domainReferrerFilesPath = "/vt/domain-referrer-files";
  private readonly domainSubdomainsPath = "/vt/domain-subdomains";
  private readonly domainHistoricalWhoisPath = "/vt/domain-historical-whois";
  private readonly domainHistoricalSslCertsPath = "/vt/domain-historical-ssl-certs";
  private readonly urlPath = "/vt/url";
  private readonly urlServingIpPath = "/vt/url-serving-ip";

  constructor(
    private readonly httpClient: HttpClient,
    private readonly envService: EnvService,
  ) {}

  public async vtHashSearch(text: string) {
    const options = this.envService.getImxServerHttpOptions({ hash: text });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.hashPath}`, options)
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

  public async vtHashTtpSearch(text: string) {
    const options = this.envService.getImxServerHttpOptions({ hash: text });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.hashTtpPath}`, options)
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

  public async vtIpSearch(ip: string) {
    const options = this.envService.getImxServerHttpOptions({ ip: ip });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient.get<VtApiResponse>(`${this.imxServerUrl}${this.ipPath}`, options).subscribe({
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

  public async vtIpResolutions(ip: string, limit: number = 40, cursor: string | null = null) {
    const options = this.envService.getImxServerHttpOptions({
      ip: ip,
      limit: limit,
      cursor: cursor,
    });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.ipResolutionsPath}`, options)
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

  public async vtIpCommunicatingFiles(
    ip: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    const options = this.envService.getImxServerHttpOptions({
      ip: ip,
      limit: limit,
      cursor: cursor,
    });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.ipCommunicatingFilesPath}`, options)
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

  public async vtIpHistoricalSslCerts(
    ip: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    const options = this.envService.getImxServerHttpOptions({
      ip: ip,
      limit: limit,
      cursor: cursor,
    });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.ipHistoricalSslCertsPath}`, options)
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

  public async vtIpHistoricalWhois(ip: string, limit: number = 40, cursor: string | null = null) {
    const options = this.envService.getImxServerHttpOptions({
      ip: ip,
      limit: limit,
      cursor: cursor,
    });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.ipHistoricalWhoisPath}`, options)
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

  public async vtSigmaRule(ruleId: string) {
    const options = this.envService.getImxServerHttpOptions({ ruleId: ruleId });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.sigmaRulePath}`, options)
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

  public async vtIpReferrerFiles(ip: string, limit: number = 40, cursor: string | null = null) {
    const options = this.envService.getImxServerHttpOptions({
      ip: ip,
      limit: limit,
      cursor: cursor,
    });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.ipReferrerFilesPath}`, options)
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

  public async vtDomainSearch(domain: string) {
    const options = this.envService.getImxServerHttpOptions({ domain: domain });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.domainPath}`, options)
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

  public async vtUrlSearch(url: string) {
    const options = this.envService.getImxServerHttpOptions({ url: url });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient.get<VtApiResponse>(`${this.imxServerUrl}${this.urlPath}`, options).subscribe({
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

  public async vtUrlServingIp(url: string) {
    const options = this.envService.getImxServerHttpOptions({ url: url });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.urlServingIpPath}`, options)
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

  public async vtDomainResolutions(
    domain: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    const options = this.envService.getImxServerHttpOptions({
      domain: domain,
      limit: limit,
      cursor: cursor,
    });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.domainResolutionsPath}`, options)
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

  public async vtDomainCommunicatingFiles(
    domain: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    const options = this.envService.getImxServerHttpOptions({
      domain: domain,
      limit: limit,
      cursor: cursor,
    });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.domainCommunicatingFilesPath}`, options)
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

  public async vtDomainReferrerFiles(
    domain: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    const options = this.envService.getImxServerHttpOptions({
      domain: domain,
      limit: limit,
      cursor: cursor,
    });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.domainReferrerFilesPath}`, options)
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

  public async vtDomainSubdomains(
    domain: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    const options = this.envService.getImxServerHttpOptions({
      domain: domain,
      limit: limit,
      cursor: cursor,
    });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.domainSubdomainsPath}`, options)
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

  public async vtDomainHistoricalWhois(
    domain: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    const options = this.envService.getImxServerHttpOptions({
      domain: domain,
      limit: limit,
      cursor: cursor,
    });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.domainHistoricalWhoisPath}`, options)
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

  public async vtDomainHistoricalSslCerts(
    domain: string,
    limit: number = 40,
    cursor: string | null = null,
  ) {
    const options = this.envService.getImxServerHttpOptions({
      domain: domain,
      limit: limit,
      cursor: cursor,
    });

    return new Promise<VtApiResponse>((resolve, reject) => {
      this.httpClient
        .get<VtApiResponse>(`${this.imxServerUrl}${this.domainHistoricalSslCertsPath}`, options)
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
