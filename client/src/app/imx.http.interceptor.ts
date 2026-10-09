import { Injectable } from "@angular/core";
import {
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
  HttpResponse,
} from "@angular/common/http";
import { catchError, Observable, tap } from "rxjs";
import { EnvService } from "@app/env-service/env.service";
import { LoggingService } from "@app/logging-service/logging.service";
import { AnnouncementService } from "./announcement-service/announcement-service.service";

@Injectable()
export class ImxHttpInterceptor implements HttpInterceptor {
  constructor(
    private readonly envService: EnvService,
    private readonly loggingService: LoggingService,
    private readonly announcementService: AnnouncementService,
  ) {}

  // Public Functions

  public intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (this.envService.isInit() === false) return next.handle(req);

    let log = {
      reqUrl: req.url,
      reqBody: JSON.stringify(req.body),
      reqMethod: req.method,
      reqHeaders: JSON.stringify(req.headers),
      origin: `${window.location.origin}${window.location.pathname}`,
      authType: this.envService.getConfig("auth_mode")
        ? this.envService.getConfig("auth_mode")
        : "unknown",
      user: this.envService.getUsername(),
      resStatus: undefined,
      resTime: undefined,
      resBody: undefined,
      resMessage: undefined,
    };

    return this.nextReturn(req, next, log);
  }

  // Private Functions

  private nextReturn(
    req: HttpRequest<any>,
    next: HttpHandler,
    log: any,
  ): Observable<HttpEvent<any>> {
    const startTime = performance.now();

    return next.handle(req).pipe(
      tap((res) => {
        if (res instanceof HttpResponse) {
          this.logIntercept(req, log, startTime, res, false);
        }
      }),
      catchError((error) => {
        this.processError(error);
        this.logIntercept(req, log, startTime, error, true);
        throw error;
      }),
    );
  }

  private logIntercept(
    req: HttpRequest<any>,
    log: any,
    startTime: number,
    event: any,
    isErr: boolean,
  ): void {
    let loggingURL = `${this.envService.imxServerUrl}/logging`;

    const elapsed = performance.now() - startTime;

    log.resTime = `${elapsed} ms`;
    log.resStatus = event.status || 500;
    if (isErr) {
      log.resMessage = event.message || event.statusText || "No Error Message";
    } else {
      log.resBody = req.url.includes("assets/CHANGELOG.md")
        ? "CHANGELOG.md"
        : JSON.stringify(event.body);
    }

    if (!req.url.includes(`${this.envService.imxServerUrl}/logging`)) {
      this.loggingService.sendLog(loggingURL, log, "imx.client");
    }
  }

  private processError(err: any): void {
    console.error(err);

    let message = `${err.status} : ${err.message || "Something went wrong"}`;
    if (this.swapErrorMessage(err)) message = `${err.status} : ${err.error.message}`;

    const title = err.name;
    if (err.status !== 404) {
      this.announcementService.show(title, message, "error", false);
    }
  }

  private swapErrorMessage(err: any): boolean {
    if (err?.error?.message) {
      if (err?.error?.message.includes("user-data")) {
        return false;
      }

      return true;
    }

    return false;
  }
}
