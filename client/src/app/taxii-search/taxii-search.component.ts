import { Component, OnInit, ChangeDetectionStrategy, OnDestroy } from "@angular/core";
import { faServer, faUserFriends, faList } from "@fortawesome/free-solid-svg-icons";
import { faAngleDoubleRight } from "@fortawesome/free-solid-svg-icons";
import { StixService } from "../stix-service.service";
import { TaxiiCollection } from "../types/api";
import { TaxiiDiscovery, TaxiiRootDetails } from "./types";
import { TaxiiService } from "@app/taxii-service/taxii.service";

@Component({
  selector: "app-taxii-search",
  standalone: false,
  templateUrl: "./taxii-search.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ["./taxii-search.component.css", "../bundle/bundle.component.css"],
})
export class TaxiiSearchComponent implements OnInit, OnDestroy {
  protected readonly faServer = faServer;
  protected readonly faUserFriends = faUserFriends;
  protected readonly faList = faList;
  protected readonly faRight = faAngleDoubleRight;

  public selectedRoot = "";
  public selectedCollection: TaxiiCollection | null = null;
  public roots: TaxiiRootDetails[] = [];
  public collections: Record<string, TaxiiCollection[]> = {};
  public serverInfo: TaxiiDiscovery | null = null;
  public globalSearch = false;
  public statusPage = false;

  constructor(
    public stixService: StixService,
    protected taxiiService: TaxiiService,
  ) {}

  ngOnInit() {}

  ngOnDestroy(): void {
    this.taxiiService.resetSelections();
  }

  public getAvailableAPIRoots() {
    if (this.stixService.taxiiServerType == "ais") {
      this.roots = this.stixService.apiRootDetails.filter((a) => a["api-root"] != "ingest");
      return;
    }

    this.roots = [];
    this.stixService.apiRootDetails?.forEach((root) => {
      this.roots.push(root);
    });
  }

  public getAvailableCollections() {
    this.collections = {};
    this.stixService.apiRoots2.forEach((root) => {
      root.collections.forEach((collection) => {
        if (!this.collections[root["apiPath"]]) this.collections[root["apiPath"]] = [];

        this.collections[root["apiPath"]].push(collection);
      });
    });
  }

  public setServerInfo(data: TaxiiDiscovery | null) {
    this.serverInfo = data;
  }

  public selectRoot(root: string) {
    this.selectedRoot = root;
  }

  public selectCollection(collection: TaxiiCollection | null) {
    this.selectedCollection = collection;
  }

  public selectGlobalSearch(bool: boolean) {
    this.globalSearch = bool;
  }

  public selectStatus(bool: boolean) {
    this.statusPage = bool;
  }
}
