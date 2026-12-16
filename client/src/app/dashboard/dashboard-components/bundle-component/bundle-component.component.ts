import {
  Component,
  EventEmitter,
  Input,
  Output,
  SimpleChanges,
  ChangeDetectionStrategy,
} from "@angular/core";
import { Router } from "@angular/router";
import { faSearch, faTimes, faUndo } from "@fortawesome/free-solid-svg-icons";
import { EnvService } from "@app/env-service/env.service";
import { SavedBundlesService } from "@app/saved-bundles/saved-bundles-service/saved-bundles.service";
import { StixService } from "@app/stix-service.service";
import { v4 as uuid } from "uuid";

@Component({
  selector: "app-bundle-component",
  templateUrl: "./bundle-component.component.html",
  styleUrls: [
    "./bundle-component.component.css",
    "../../dashboard.component.css",
    "../../../app.component.css",
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class BundleComponentComponent {
  @Input() currentSelection = "";
  @Input() bundleLoading = false;
  @Output() loadingChange = new EventEmitter<boolean>();

  // Public Variables

  protected faUndo = faUndo;
  protected faSearch = faSearch;
  protected faTimes = faTimes;

  protected serverTotalPages: number = 0;
  protected currentPage: number = 1;

  protected savedBundles: any[] = [];
  protected filteredBundles: any[] = [];
  protected pagesArr: any[] = [];

  protected searchText: string = "";

  // Private Variables

  private size: number = 0;

  private isSearching: boolean = false;

  private searchDebounceTimer: any = null;

  constructor(
    private readonly stixService: StixService,
    private readonly savedBundlesService: SavedBundlesService,
    private readonly envService: EnvService,
    private readonly router: Router,
  ) {}

  // Public Functions

  public async getBundles(): Promise<void> {
    if (this.bundleLoading) return;
    if (!this.currentSelection) {
      this.currentSelection = this.envService.getUsername();
    }

    this.bundleLoading = true;
    this.loadingChange.emit(this.bundleLoading);

    try {
      const result: any = await this.savedBundlesService.getSavedBundles(
        this.currentPage,
        "na",
        this.currentSelection,
      );

      this.savedBundles = result?.data?.hits?.hits ?? [];
      this.serverTotalPages = Math.ceil((result?.data?.hits?.total?.value ?? 0) / this.size);
    } catch (err) {
      console.error("Get bundles error:", err);
      this.savedBundles = [];
      this.serverTotalPages = 0;
    }

    this.filteredBundles = [...this.savedBundles];
    this.pagesArr = this.createArray(this.serverTotalPages);

    this.bundleLoading = false;
    this.loadingChange.emit(this.bundleLoading);
  }

  public async ngOnChanges(changes: SimpleChanges): Promise<void> {
    if (changes["currentSelection"]) {
      this.currentPage = 1;
      await this.getBundles();
    }
  }

  public async ngOnInit(): Promise<void> {
    this.size = 10;

    await this.getBundles();
  }

  // Protected Functions

  protected clearSearch(): void {
    this.searchText = "";
    if (this.isSearching) {
      this.isSearching = false;
      this.currentPage = 1;
      this.getBundles();
    } else {
      this.filteredBundles = [...this.savedBundles];
    }
  }

  protected downloadBundle(obj: any): void {
    if (this.bundleLoading) return;

    let data = this.bundleObjects(obj);

    if (!data) return;

    const bundle = {
      type: "bundle",
      id: `bundle--${uuid()}`,
      objects: data,
    };

    let file = new Blob([JSON.stringify(bundle)], { type: "text/plain" });
    let a = document.createElement("a"),
      url = URL.createObjectURL(file);
    a.href = url;
    a.download = obj?._source?.name
      ? obj._source.name.endsWith(".json")
        ? obj._source.name
        : `${obj._source.name}.json`
      : "bundle.json";
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  protected importBundle(obj: any): void {
    if (this.bundleLoading) return;

    const objects = this.bundleObjects(obj);

    if (objects) {
      this.stixService.hasObjectsToLoad = true;
      this.stixService.objectsToLoad = [...objects];
      this.stixService.importReportName = obj._source.name;
      // localStorage.setItem("objects-to-load", JSON.stringify(obj._source.bundle));
      this.router.navigate(["/", "bundle"]);
    }
  }

  protected async nextPage(direction: string): Promise<void> {
    if (this.bundleLoading) return;

    switch (direction) {
      case "right":
        if (this.currentPage === this.serverTotalPages) return;
        this.currentPage++;
        break;
      case "left":
        if (this.currentPage === 1) return;

        this.currentPage--;
        break;
    }

    await this.getBundles();
  }

  protected onBundleSearchInput(): void {
    if (this.searchDebounceTimer) {
      clearTimeout(this.searchDebounceTimer);
    }

    if (!this.searchText.trim()) {
      this.clearSearch();
      return;
    }

    this.searchDebounceTimer = setTimeout(() => {
      this.searchBundles();
    }, 300);
  }

  protected previewBundle(obj: any): void {
    if (this.bundleLoading) return;

    let data = this.bundleObjects(obj);

    if (!data) return;

    const bundle = {
      type: "bundle",
      id: `bundle--${uuid()}`,
      objects: data,
    };

    let file = new Blob([JSON.stringify(bundle)], { type: "text/plain" });
    let _a = document.createElement("a"),
      url = URL.createObjectURL(file);
    const newTab = window.open(url);

    newTab?.document.write("<pre>", JSON.stringify(bundle, null, 2), "</pre>");
    newTab?.document.close();
  }

  protected async selectPage(pageNum: number): Promise<void> {
    if (this.bundleLoading) return;

    this.currentPage = pageNum;
    await this.getBundles();
  }

  // Private Functions

  // The server stores a saved bundle's objects as a JSON string.
  private bundleObjects(obj: any): any[] | undefined {
    const bundle = obj?._source?.bundle;

    if (!bundle) return undefined;

    return Array.isArray(bundle) ? bundle : JSON.parse(bundle);
  }

  private createArray(i: number): any[] {
    return Array.from({ length: i }, (_, i) => i);
  }

  private async searchBundles(): Promise<void> {
    if (this.bundleLoading) return;

    if (!this.currentSelection) {
      this.currentSelection = this.envService.getUsername();
    }

    const query = {
      query_string: {
        query: `*${this.searchText}*`,
        fields: ["name"],
        default_operator: "AND",
      },
    };

    this.bundleLoading = true;
    this.loadingChange.emit(this.bundleLoading);

    try {
      const result: any = await this.savedBundlesService.getSavedBundles(
        1,
        "na",
        this.currentSelection,
        query,
      );

      if (result?.data?.hits?.hits) {
        this.filteredBundles = result.data.hits.hits;
        this.serverTotalPages = Math.ceil(
          (result.data.hits.total?.value || result.data.hits.hits.length) / this.size,
        );
        this.pagesArr = this.createArray(this.serverTotalPages);
        this.isSearching = true;
      }
    } catch (err) {
      console.error("Search bundles error:", err);
    }

    this.bundleLoading = false;
    this.loadingChange.emit(this.bundleLoading);
  }
}
