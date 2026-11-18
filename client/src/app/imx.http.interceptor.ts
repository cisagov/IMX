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
import { serverErrorMessage } from "./types/api";

const MAX_LOG_BODY_LENGTH = 100_000;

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
      reqBody: this.truncateBody(JSON.stringify(req.body)),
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
        // An oversized log payload shouldn't surface to the user
        const isLogTooLarge =
          req.url.includes(`${this.envService.imxServerUrl}/logging`) && error.status === 413;
        if (!isLogTooLarge) this.processError(error);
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
        : this.truncateBody(JSON.stringify(event.body));
    }

    if (!req.url.includes(`${this.envService.imxServerUrl}/logging`)) {
      this.loggingService.sendLog(loggingURL, log, "imx.client").catch(() => {});
    }
  }

  // Keeps log payloads under the server's JSON size limit (MAX_JSON_SIZE, 1 MiB by default)
  private truncateBody(body: string | undefined): string | undefined {
    if (!body || body.length <= MAX_LOG_BODY_LENGTH) return body;
    return `${body.slice(0, MAX_LOG_BODY_LENGTH)}…[truncated, ${body.length} chars total]`;
  }

  private processError(err: any): void {
    console.error(err);

    let message = `${err.status} : ${err.message || "Something went wrong"}`;
    const serverMessage = serverErrorMessage(err);
    if (serverMessage && !serverMessage.includes("user-data")) {
      message = `${err.status} : ${serverMessage}`;
    }

    const title = err.name;
    if (err.status !== 404) {
      this.announcementService.show(title, message, "error", false);
    }
  }
}
