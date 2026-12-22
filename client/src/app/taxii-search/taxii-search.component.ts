import { Component, ChangeDetectionStrategy, OnDestroy } from "@angular/core";
import { faServer, faUserFriends, faList } from "@fortawesome/free-solid-svg-icons";
import { faAngleDoubleRight } from "@fortawesome/free-solid-svg-icons";
import { StixService } from "../stix-service.service";
import { TaxiiCollection } from "../types/api";
import { ConnectedRoot, TaxiiDiscovery, TaxiiRootDetails } from "./types";
import { TaxiiService } from "@app/taxii-service/taxii.service";

/**
 * Search page. Shows one of three views: the info view (the TAXII server with its API roots and
 * collections), the query view (for a selected collection or a global search), or the submission
 * status view.
 */
@Component({
  selector: "app-taxii-search",
  standalone: false,
  templateUrl: "./taxii-search.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ["./taxii-search.component.css", "../bundle/bundle.component.css"],
})
export class TaxiiSearchComponent implements OnDestroy {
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

  /** The view currently shown. It only changes when a view asks to open or close. */
  protected view: "info" | "query" | "status" = "info";

  constructor(
    protected taxiiService: TaxiiService,
    public stixService: StixService,
  ) {}

  /**
   * Clear the selected API root and collection so the next visit starts on the info view
   */
  ngOnDestroy(): void {
    this.taxiiService.resetSelections();
  }

  /**
   * Copy the connected server's API roots into `roots`. On the AIS server the `ingest` root is
   * left out.
   */
  public getAvailableAPIRoots() {
    this.roots = Object.values<ConnectedRoot>(this.taxiiService.roots ?? {}).map((root) => ({
      "api-root": this.taxiiService.rootPathFromUrl(root.url),
      title: root.title,
      description: root.description,
      versions: root.versions,
      max_content_length: root.max_content_length,
      collections: Object.values(root.collections ?? {}),
    }));

    if (this.taxiiService.selectedTaxiiServer == "ais") {
      this.roots = this.roots.filter((a) => a["api-root"] != "ingest");
    }
  }

  /**
   * Group the connected server's collections by API root path into `collections`
   */
  public getAvailableCollections() {
    this.collections = {};
    Object.values<ConnectedRoot>(this.taxiiService.roots ?? {}).forEach((root) => {
      const apiPath = this.taxiiService.rootPathFromUrl(root.url);
      Object.values(root.collections ?? {}).forEach((collection) => {
        if (!this.collections[apiPath]) this.collections[apiPath] = [];

        this.collections[apiPath].push(collection);
      });
    });
  }

  /**
   * Record the chosen API root
   * @param root path of the API root
   */
  public selectRoot(root: string) {
    this.selectedRoot = root;
  }

  /**
   * Record the collection chosen in the info view and open the query view for it
   * @param collection the chosen collection, or null to clear it without changing view
   */
  public selectCollection(collection: TaxiiCollection | null) {
    this.selectedCollection = collection;
    if (!collection) return;

    this.globalSearch = false;
    this.view = "query";
  }

  /**
   * Open the query view for a global search, or leave the query view. The query view emits
   * false when Back is clicked, for a collection search as well as a global one.
   * @param bool true to open global search, false to return to the info view
   */
  public selectGlobalSearch(bool: boolean) {
    this.globalSearch = bool;
    this.view = bool ? "query" : "info";
  }

  /**
   * Open or close the submission status view
   * @param bool true to open the status view, false to return to the info view
   */
  public selectStatus(bool: boolean) {
    this.statusPage = bool;
    this.view = bool ? "status" : "info";
  }
}
