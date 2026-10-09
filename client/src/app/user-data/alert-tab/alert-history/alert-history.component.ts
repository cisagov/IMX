import type { PublishRoot } from "../../../types/api";
import { discoverAlertRoots } from "../alert-discovery";
import type { AlertHit } from "../../../types/alerts";
import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import {
  faArrowRight,
  faArrowLeft,
  faAngleUp,
  faAngleDown,
} from "@fortawesome/free-solid-svg-icons";
import { AlertService } from "./alert-service/alert.service";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { StixService } from "@app/stix-service.service";
import { EnvService } from "@app/env-service/env.service";

@Component({
  selector: "app-alert-history",
  templateUrl: "./alert-history.component.html",
  styleUrls: ["./alert-history.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AlertHistoryComponent implements OnInit {
  faArrowRight = faArrowRight;
  faArrowLeft = faArrowLeft;
  faAngleUp = faAngleUp;
  faAngleDown = faAngleDown;

  alertTable: AlertHit[] = [];

  isLoading: boolean = false;
  isSearching: boolean = false;

  currentPage: number = 1;
  totalPages: number = 0;
  rowNumber: number = -1;

  alertResults: any = {};

  sortKey: string = "na";

  apiRootDetails: PublishRoot[] = [];
  targets: string[] = [];

  httpHeaders = new HttpHeaders().set("Accept", "application/taxii+json;version=2.1");

  constructor(
    private readonly alertService: AlertService,
    private readonly httpClient: HttpClient,
    private readonly stixService: StixService,
    private readonly envService: EnvService,
  ) {}

  ngOnInit(): void {
    this.getAlerts();
  }

  async getAlerts() {
    this.isLoading = true;
    this.targets = [];

    try {
      this.apiRootDetails = await this.getApiRoots();
      const result = await this.alertService.getAlerts(this.currentPage, this.sortKey);
      this.totalPages = Math.ceil(result.total.value / 15);

      for (let hit of result.hits) {
        if (hit._source.query.type === "collection") {
          this.pushTargets(hit);
        }
      }

      this.alertTable = result.hits;
      this.isLoading = false;
    } catch (err) {
      console.error(err);
      this.targets = [];
      this.isLoading = false;
      this.alertTable = [];
    }
  }

  pushTargets(hit: AlertHit): void {
    let colFound = false;

    for (let root of this.apiRootDetails) {
      if (hit._source.query.apiRoot === root.apiPath) {
        for (let col of root.collections) {
          if (col.id === hit._source.query.collectionID) {
            colFound = true;
            this.targets.push(`${root.title}/${col.title}`);
          }
        }

        if (colFound === true) break;
      }
    }

    if (colFound === false) this.targets.push("Did not find Target");
  }

  getApiRoots(): Promise<PublishRoot[]> {
    return discoverAlertRoots(this.httpClient, this.stixService, this.envService);
  }

  getTarget(index: number) {
    return this.targets[index];
  }

  getHits(index: number) {
    if (this.alertTable[index]._source.hits > 50) {
      return "50+";
    } else {
      return this.alertTable[index]._source.hits;
    }
  }

  async changeShow(index: number) {
    let result = confirm(
      "This will open a new tab and search for objects, click confirm to continue",
    );

    if (result === true) {
      //Update read on alert
      if (this.alertTable[index]._source.read === false) {
        this.alertTable[index]._source.read = true;
        await this.alertService.updateAlert(this.alertTable[index]);
        this.stixService.getUnreadAlerts();
      }

      //Store reference in stixService
      localStorage["currentAlert"] = JSON.stringify(this.alertTable[index]);

      //Redirect to new tab to query page (use stix service to hopefully populate)
      window.open("/query-stix");
    }
  }

  async nextPage(direction: "left" | "right") {
    await this.envService.checkAuth("/my-profile");

    switch (direction) {
      case "left":
        this.currentPage--;
        break;
      case "right":
        this.currentPage++;
        break;
    }
    this.getAlerts();
  }
}
