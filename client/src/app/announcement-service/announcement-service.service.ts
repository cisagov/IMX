import { Injectable, OnDestroy } from "@angular/core";
import { Subject } from "rxjs";

@Injectable({
  providedIn: "root",
})
export class AnnouncementService implements OnDestroy {
  // Private Vars

  private announcementID: number = 0;

  private closeTimer$ = new Subject<any>();

  // Public Vars

  public toasts: any[] = [];

  constructor() {}

  //  Public Functions

  public downloadJson(data: any, filename: string, id: number): void {
    this.setDownloadingStatus(id, true);
    const sJson = JSON.stringify(data, null, 2);
    const element = document.createElement("a");
    element.setAttribute("href", "data:text/json;charset=UTF-8," + encodeURIComponent(sJson));
    element.setAttribute("download", filename);
    element.style.display = "none";
    document.body.appendChild(element);
    element.click(); // simulate click
    document.body.removeChild(element);

    setTimeout(() => {
      this.setDownloadingStatus(id, false);
    }, 500);
  }

  public ngOnDestroy(): void {
    this.closeTimer$.next(null);
  }

  public remove(toast?: unknown) {
    if (toast) {
      this.toasts = this.toasts.filter((t) => t !== toast);
    } else if (this.toasts.length > 0) {
      this.remove(this.toasts[this.toasts.length - 1]);
    }
  }

  public show(
    heading: string,
    body: string,
    type: string,
    isBodyJson: boolean,
    filename?: string,
    isGitLabIssue?: boolean | null,
    gitlabIssueUrl?: string | null,
    actionButton?: { label: string; callback: () => void } | null,
    delay = 100000,
    autohide = true,
  ) {
    if (isBodyJson) body = JSON.parse(body.replace(/\\n/g, " ").replace(/\\t/g, ""));
    this.announcementID++;
    this.toasts.push({
      id: this.announcementID,
      type: type,
      heading: heading,
      body: body,
      isBodyJson: isBodyJson,
      isGitLabIssue: isGitLabIssue != null,
      isJsonBodyExpanded: false,
      isJsonDownloading: false,
      filename: filename || "response.json",
      gitlabIssueUrl: gitlabIssueUrl || "",
      actionButton: actionButton || null,
      delay: delay,
      autohide: autohide,
    });

    return this.toasts.length - 1;
  }

  // Private Functions

  private setDownloadingStatus(id: number, isDownloading: boolean): void {
    for (let currToast of this.toasts) {
      if (currToast.id === id) {
        currToast.isJsonDownloading = isDownloading;
        break;
      }
    }
  }
}
