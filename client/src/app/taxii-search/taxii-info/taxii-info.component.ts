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
import { TaxiiRootDetails } from "../types";
import { StixService } from "@app/stix-service.service";
import { TaxiiService } from "@app/taxii-service/taxii.service";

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

  @Output() public selectCollection: EventEmitter<any>;
  @Output() public selectGlobalSearch: EventEmitter<any>;
  @Output() public selectStatus: EventEmitter<any>;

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

  public ngOnInit() {
    this.taxiiServerSelection = this.taxiiService.getSelectedTaxiiServer();
  }

  protected async changeServer(): Promise<void> {
    await this.envService.checkAuth("/home");
    await this.taxiiService.connect(this.taxiiServerSelection);
  }

  protected selectApiRoot(root: any) {
    this.taxiiService.selectRoot(root);
  }

  protected refresh() {
    this.taxiiService.reconnect();
  }

  protected getApiVersions(root: TaxiiRootDetails) {
    if (!root["versions"]) return [];

    const versions: string[] = [];

    root.versions.forEach((version) => {
      versions.push(`v${version.split("version=")[1]}`);
    });

    return versions;
  }
}
