import type { PublishRoot } from "../../../types/api";
import { discoverAlertRoots } from "../alert-discovery";
import type { AlertSubscriptionHit } from "../../../types/alerts";
import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import {
  faArrowRight,
  faArrowLeft,
  faAngleUp,
  faAngleDown,
  faPlus,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { MatDialog } from "@angular/material/dialog";
import { AlertSubDialogueComponent } from "./alert-sub-dialogue/alert-sub-dialogue.component";
import { AlertSubsService } from "./alert-subs-service/alert-subs.service";
import { StixService } from "@app/stix-service.service";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { AnnouncementService } from "@app/announcement-service/announcement-service.service";
import { EnvService } from "@app/env-service/env.service";

@Component({
  selector: "app-alert-subscriptions",
  templateUrl: "./alert-subscriptions.component.html",
  styleUrls: ["./alert-subscriptions.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AlertSubscriptionsComponent implements OnInit {
  faArrowRight = faArrowRight;
  faArrowLeft = faArrowLeft;
  faAngleUp = faAngleUp;
  faAngleDown = faAngleDown;
  faPlus = faPlus;
  faTrash = faTrash;

  alertSubsTable: AlertSubscriptionHit[] = [];
  apiRootDetails: PublishRoot[] = [];
  apiRoots: PublishRoot[] = [];

  isLoading: boolean = true;

  currentPage: number = 1;
  totalPages: number = 0;
  rowNumber: number = -1;

  alertResults: any = {};

  sortKey: string = "na";

  descriptions: string[] = [];

  httpHeaders = new HttpHeaders().set("Accept", "application/taxii+json;version=2.1");

  constructor(
    public subDialog: MatDialog,
    private readonly alertSubsService: AlertSubsService,
    private readonly stixService: StixService,
    private readonly httpClient: HttpClient,
    private readonly announcement: AnnouncementService,
    private readonly envService: EnvService,
  ) {}

  ngOnInit(): void {
    this.getSubs();
  }

  async getSubs(): Promise<void> {
    this.isLoading = true;
    this.descriptions = [];

    try {
      const getSubsRes = await this.alertSubsService.getAlertSubs(this.currentPage, this.sortKey);
      this.totalPages = Math.ceil(getSubsRes.total.value / 15);

      this.alertSubsTable = getSubsRes.hits;
      this.apiRoots = await this.getApiRoots();

      for (let hit of getSubsRes.hits) {
        this.pushDescription(hit);
      }

      this.stixService.getUnreadAlerts();
    } catch (error) {
      console.error(error);
      this.alertSubsTable = [];
    } finally {
      this.isLoading = false;
    }
  }

  pushDescription(hit: AlertSubscriptionHit): void {
    let currRoot = hit._source.sub.apiRootPath;
    let currCollectionId = hit._source.sub.collection;
    let collFound = false;

    for (let root of this.apiRoots) {
      if (root.apiPath === currRoot) {
        for (let coll of root.collections) {
          if (coll.id === currCollectionId) {
            collFound = true;
            this.descriptions.push(`${root.title}/${coll.title}`);
            break;
          }
        }

        if (collFound === true) break;
      }
    }

    if (collFound === false) this.descriptions.push("Did not find");
  }

  getApiRoots(): Promise<PublishRoot[]> {
    return discoverAlertRoots(this.httpClient, this.stixService, this.envService);
  }

  async addSub() {
    await this.envService.checkAuth("/my-profile");
    const dialogRef = this.subDialog.open(AlertSubDialogueComponent, {
      data: { apiRoots: this.apiRoots },
      height: "600px",
      width: `${window.innerWidth / 2}px`,
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result?.status === 201) {
        this.announcement.show(
          "Subscription Created",
          "You have successfully subscribed for an alert",
          "success",
          false,
        );
        this.getSubs();
      }
    });
  }

  changeShow(index: number) {
    if (this.rowNumber === index) {
      this.rowNumber = -1;
    } else {
      const source = this.alertSubsTable[index]._source;
      this.alertResults = {
        taxiiServer: source.taxiiServer,
        type: source.type,
        sub: source.sub,
        "@created_timestamp": source["@created_timestamp"],
      };
      this.rowNumber = index;
    }
  }

  async deleteSub(obj: AlertSubscriptionHit) {
    await this.envService.checkAuth("/my-profile");
    const result = await this.alertSubsService.removeAlertSub(obj._id);

    if (result.status === 200) {
      this.announcement.show(
        "Subscription Removed",
        "You have successfully unsubscribed for an alert",
        "success",
        false,
      );
      this.getSubs();
    } else {
      this.announcement.show(
        "Subscription Error",
        "There was an error communicating to the IMX Server to remove your subscription. Please refresh and try again or create a support request",
        "error",
        false,
      );
    }
  }

  getTarget(index: number) {
    return this.descriptions[index];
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
    this.getSubs();
  }
}
