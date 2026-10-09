import { Component, OnInit, HostListener, ChangeDetectionStrategy } from "@angular/core";
import { StixService } from "../stix-service.service";
import { EnvService } from "../env-service/env.service";

@Component({
  selector: "app-home",
  templateUrl: "./home.component.html",
  styleUrls: ["./home.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class HomeComponent implements OnInit {
  screenWidth: any;
  userRoles: string[] = [];
  editorLink: string | null = null;

  @HostListener("window:resize")
  onWindowResize() {
    this.screenWidth = window.innerWidth;
  }

  constructor(
    public stixService: StixService,
    private envService: EnvService,
  ) {}

  ngOnInit(): void {
    this.stixService.getUnreadAlerts();
    if (this.stixService.getGuided()) {
      this.editorLink = "/guided";
    } else {
      this.editorLink = "/bundle";
    }

    this.screenWidth = window.innerWidth;

    this.userRoles = this.envService.getUserRoles();
  }

  get isAdmin(): boolean {
    if (this.userRoles.length === 0) return false;

    if (this.userRoles.includes("imx-admin")) return true;

    return false;
  }
}
