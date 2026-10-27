import { Component, ElementRef, OnInit, ViewChild, ChangeDetectionStrategy } from "@angular/core";
import { Event, NavigationEnd, Router } from "@angular/router";
import {
  faAngleDown,
  faAngleLeft,
  faBan,
  faBell,
  faCheckCircle,
  faCog,
  faDownload,
  faEdit,
  faEllipsisH,
  faExclamationTriangle,
  faInfoCircle,
  faPaperPlane,
  faQuestionCircle,
  faSearch,
  faTimesCircle,
  faUser,
  faUserTie,
} from "@fortawesome/free-solid-svg-icons";
import { AnnouncementService } from "./announcement-service/announcement-service.service";
import { AuthService } from "./auth/auth.service";
import { EnvService } from "./env-service/env.service";
import { StixService } from "./stix-service.service";
import { TaxiiService } from "./taxii-service/taxii.service";

export interface MarkdownChangelog {
  version: string;
  date: string;
  sections: { title: string; items: string[] }[];
}

@Component({
  selector: "app-root",
  templateUrl: "./app.component.html",
  styleUrls: ["./app.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AppComponent implements OnInit {
  @ViewChild("toastMessage") spanElement!: ElementRef<HTMLElement>;

  // Private Vars

  private currentUrl: string = "";

  // Protected Vars

  protected faAngleDown = faAngleDown;
  protected faAngleLeft = faAngleLeft;
  protected faBan = faBan;
  protected faCog = faCog;
  protected faDownload = faDownload;
  protected faPaperPlane = faPaperPlane;
  protected faEdit = faEdit;
  protected faSearch = faSearch;
  protected faUser = faUser;
  protected faUserTie = faUserTie;
  protected faBell = faBell;
  protected faQuestionCircle = faQuestionCircle;
  protected faEllipsis = faEllipsisH;
  protected faCheckCircle = faCheckCircle;
  protected faTimesCircle = faTimesCircle;
  protected faExclamationTriangle = faExclamationTriangle;
  protected faInfoCircle = faInfoCircle;

  protected showAdmin: boolean = false;
  protected initComplete: boolean = false;
  protected isJsonBodyExpanded: boolean = false;
  protected isGuided: boolean = false;
  protected fullScreenMode: boolean = false;
  protected hideHelp: boolean = false;

  protected currentPage: string = "";
  protected env: string = "";
  protected envError: string = "";
  protected editorType = "";
  protected siteTitle: string = "";

  protected markdownChangelog: MarkdownChangelog[] = [];

  get isAuthenticated(): boolean {
    return this.authService.isAuthenticated;
  }

  constructor(
    protected readonly announcementService: AnnouncementService,
    private readonly authService: AuthService,
    private readonly stixService: StixService,
    private readonly taxiiService: TaxiiService,
    private readonly router: Router,
    private readonly envService: EnvService,
  ) {
    this.editorType = "bundle";
  }

  // Public Functions

  public async ngOnInit(): Promise<void> {
    if (!this.envService.isInit()) {
      await this.envService.waitInit();
    }
    this.envError = this.envService.getError();
    if (this.envError !== "") return;

    let targetTaxii = this.envService.getConfigArr("taxii_servers", 0);
    if (localStorage.getItem("selectedTaxiiServer") !== null)
      targetTaxii = localStorage.getItem("selectedTaxiiServer");
    try {
      await this.taxiiService.connect(targetTaxii);
    } catch (err) {
      console.error(err);
    }

    this.announcementService.show(
      "Last Access:",
      this.envService.getConfig("last_access"),
      "success",
      false,
    );

    this.stixService.getData().subscribe((data) => {
      switch (data.type) {
        case "hide-help":
          this.hideHelp = true;
          break;
        case "full-screen":
          this.fullScreenMode = data.value;
      }
    });

    this.initComplete = true;

    this.siteTitle = this.envService.getConfig("siteTitle");
    this.env = this.envService.getConfig("env");
    this.markdownChangelog = this.envService.getChangelog();

    this.showAdmin = this.authService.isAdmin();

    this.setGuided();

    this.router.events.subscribe((event: Event) => {
      if (event instanceof NavigationEnd) {
        this.currentUrl = event.url;
        let urlArray = this.currentUrl.split("/");

        this.currentPage = "";
        if (urlArray[1]) this.currentPage = `${urlArray[1]}`;
        switch (this.currentPage) {
          case "bundle":
          case "add-component":
          case "custom-object":
          case "guided":
            if (this.currentPage === "bundle") {
              this.changeEditor(false);
              this.isGuided = false;
            } else if (this.currentPage === "guided") {
              this.changeEditor(true);
              this.isGuided = true;
            }
            this.currentPage = "Bundle Editor";
            break;
          case "query-stix":
            this.currentPage = "Search";
            break;
          case "reporting":
            this.currentPage = "Analytics";
            break;
          case "home":
            this.currentPage = "Home";
            break;
          case "admin-main":
            this.currentPage = "Admin Main";
            break;
          case "config":
            this.currentPage = "Config";
            break;
          case "my-profile":
            this.currentPage = "Profile";
            break;
          default:
            this.currentPage = "";
        }
      }
    });
  }

  // Protected Functions

  protected account(): void {
    if (this.envService.getConfig("auth_mode") === "oidc") {
      switch (this.envService.getConfig("oidc_provider")) {
        case "keycloak":
          window.open(`${this.envService.getConfig("oidc_issuer")}/account`, "_blank");
          return;
        case "cognito":
          console.log("placeholder");
          return;
        default:
          console.log("unsupported provider");
      }
    }
  }

  protected changeEditor(event: any): void {
    if (event) {
      this.stixService.setGuided(true);
      this.editorType = "guided";
      this.router.navigate(["/guided"]);
    } else {
      this.stixService.setGuided(false);
      this.editorType = "bundle";
      this.router.navigate(["/bundle"]);
    }

    window.scrollTo(0, 0);
  }

  protected logout(): void {
    this.stixService.db.clear();
    this.envService.logout();
  }

  protected redirectToAlerts(): void {
    if (this.router.url !== "/my-profile") {
      this.router.navigateByUrl("/my-profile", { state: { activeTab: "alerts" } });
    } else {
      this.router.navigateByUrl("/my-profile", { state: { activeTab: "alerts" } });
    }
  }

  protected selectAll(event: KeyboardEvent): void {
    if ((event.key === "a" && event.metaKey) || (event.key === "a" && event.ctrlKey)) {
      const span = this.spanElement?.nativeElement;
      if (!span) return;
      const range = document.createRange();
      range.selectNodeContents(span);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      event.preventDefault();
    }
  }

  // Private Functions

  private setGuided(): void {
    if (localStorage.getItem("isGuided") === null) {
      this.stixService.setGuided(
        this.envService.getConfig("editorType") === "guided" ? true : false,
      );
      this.isGuided = this.envService.getConfig("editorType") === "guided" ? true : false;
      this.editorType = this.isGuided ? "guided" : "bundle";
    } else {
      this.isGuided = this.stixService.getGuided();
      this.editorType = this.isGuided ? "guided" : "bundle";
    }
  }
}
