import {
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  ChangeDetectionStrategy,
} from "@angular/core";
import { faSearch, faCaretDown, faUndo, faCircle, faBook } from "@fortawesome/free-solid-svg-icons";
import { EnvService } from "@app/env-service/env.service";
import { TaxiiCollection } from "../../types/api";
import { ConnectedRoot, TaxiiRootDetails } from "../types";
import { StixService } from "@app/stix-service.service";
import { TaxiiService } from "@app/taxii-service/taxii.service";

/**
 * Info view of the search page. Shows the connected TAXII server, its API roots, and the
 * collections of the selected API root.
 */
@Component({
  selector: "app-taxii-info",
  standalone: false,
  templateUrl: "./taxii-info.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: [
    "./taxii-info.component.css",
    "../taxii-search.component.css",
    "../../dashboard/dashboard.component.css",
  ],
})
export class TaxiiInfoComponent implements OnInit {
  @Input() public globalSearch = false;

  @Output() public selectCollection: EventEmitter<TaxiiCollection | null>;
  @Output() public selectGlobalSearch: EventEmitter<boolean>;
  @Output() public selectStatus: EventEmitter<boolean>;

  protected readonly faBook = faBook;
  protected readonly faCaretDown = faCaretDown;
  protected readonly faCircle = faCircle;
  protected readonly faSearch = faSearch;
  protected readonly faUndo = faUndo;

  protected taxiiServerSelection: string = "";

  constructor(
    private readonly envService: EnvService,
    protected readonly stixService: StixService,
    protected readonly taxiiService: TaxiiService,
  ) {
    this.selectCollection = new EventEmitter();
    this.selectGlobalSearch = new EventEmitter();
    this.selectStatus = new EventEmitter();
  }

  /**
   * Show the currently connected TAXII server in the server dropdown
   */
  public ngOnInit() {
    this.taxiiServerSelection = this.taxiiService.selectedTaxiiServer;
  }

  /**
   * Connect to the server picked in the dropdown. Connecting clears the selected API root and
   * collection.
   */
  protected async changeServer(): Promise<void> {
    await this.envService.checkAuth("/home");
    await this.taxiiService.connect(this.taxiiServerSelection);
  }

  /**
   * Select an API root, which highlights it and lists its collections
   * @param root API root from the list
   */
  protected selectApiRoot(root: ConnectedRoot) {
    this.taxiiService.selectRoot(root);
  }

  /**
   * Select a collection of the selected API root and open the query view for it
   * @param collection collection from the list
   */
  protected openCollection(collection: TaxiiCollection) {
    this.taxiiService.selectCollection(collection);
    this.selectCollection.emit(collection);
  }

  /**
   * Reload the server's API roots and collections. Does nothing if they were loaded within the
   * last 10 minutes.
   */
  protected refresh() {
    this.taxiiService.reconnect();
  }

  /**
   * List the TAXII versions an API root supports as short labels
   * @param root API root details from the server
   * @returns labels such as `v2.1`, taken from media types like
   * `application/taxii+json;version=2.1`; an empty list if the root reports no versions
   */
  protected getApiVersions(root: TaxiiRootDetails) {
    if (!root["versions"]) return [];

    const versions: string[] = [];

    root.versions.forEach((version) => {
      versions.push(`v${version.split("version=")[1]}`);
    });

    return versions;
  }
}
