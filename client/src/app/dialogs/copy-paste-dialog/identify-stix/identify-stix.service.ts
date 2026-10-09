import { Injectable } from "@angular/core";
import { HttpClient, HttpErrorResponse, HttpHeaders } from "@angular/common/http";
import { EnvService } from "@app/env-service/env.service";

@Injectable({
  providedIn: "root",
})
export class IdentifyStixService {
  imxServerUrl = this.envService.imxServerUrl;
  headers = new HttpHeaders({});

  postPath = "/identify-stix";
  postPathVt = "/identify-stix-vt";
  postFilePath = "/identify-stix-file";

  constructor(
    private httpClient: HttpClient,
    private envService: EnvService,
  ) {}

  private identifyError(error: unknown): unknown {
    if (error instanceof HttpErrorResponse && typeof error.error?.message === "string") {
      return { status: error.status, message: error.error.message };
    }
    return error;
  }

  async postIdentifyStix(text: string) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body = {
      text: text,
    };

    return new Promise((resolve, reject) => {
      try {
        this.httpClient
          .post(`${this.imxServerUrl}${this.postPath}`, body, { headers: this.headers })
          .subscribe(
            (data) => resolve(data),
            (error) => resolve(this.identifyError(error)),
          );
      } catch (e) {
        reject(e);
      }
    });
  }

  async postIdentifyStixFile(formData: FormData, fileName: string, password?: string) {
    this.headers = this.headers.delete("Content-Type");
    let body = formData;
    if (password !== undefined) {
      body = new FormData();
      formData.forEach((value, key) => body.append(key, value));
      body.set("password", password);
    }

    return new Promise((resolve, reject) => {
      try {
        this.httpClient
          .put(`${this.imxServerUrl}${this.postFilePath}/${encodeURIComponent(fileName)}`, body, {
            headers: this.headers,
          })
          .subscribe(
            (data) => resolve(data),
            (error) => resolve(this.identifyError(error)),
          );
      } catch (e) {
        reject(e);
      }
    });
  }

  async postIdentifyStixVirusTotal(text: string) {
    this.headers = this.headers.set("Content-Type", "application/json");
    let body = {
      text: text,
    };

    return new Promise((resolve, reject) => {
      try {
        this.httpClient
          .post(`${this.imxServerUrl}${this.postPathVt}`, body, { headers: this.headers })
          .subscribe(
            (data) => resolve(data),
            (error) => resolve(this.identifyError(error)),
          );
      } catch (e) {
        reject(e);
      }
    });
  }
}
