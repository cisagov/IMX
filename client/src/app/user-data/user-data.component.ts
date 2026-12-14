import { Component, DOCUMENT, Inject, OnInit, ChangeDetectionStrategy } from "@angular/core";
import {
  faAngleDoubleRight,
  faCaretDown,
  faCaretUp,
  faFile,
  faSave,
} from "@fortawesome/free-solid-svg-icons";
import { EnvService } from "../env-service/env.service";
import { SubmissionsService } from "../submissions-service/submissions.service";

@Component({
  selector: "app-user-data",
  templateUrl: "./user-data.component.html",
  styleUrls: ["./user-data.component.css", "../dashboard/dashboard.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class UserDataComponent implements OnInit {
  protected faRight = faAngleDoubleRight;
  protected faFile = faFile;
  protected faSave = faSave;
  protected faCaretDown = faCaretDown;
  protected faCaretUp = faCaretUp;

  protected activeTab: string = "";
  protected currentSelection: string = "";

  protected expandSidebar: boolean = false;
  protected submissionExpanded: boolean = true;

  protected selectionOptions: string[] = [];

  private init: boolean = true;

  constructor(
    protected readonly submissions: SubmissionsService,
    private readonly envService: EnvService,
    @Inject(DOCUMENT) private readonly document: Document,
  ) {}

  // Public Functions

  async ngOnInit(): Promise<void> {
    if (this.envService.getUserArr().length === 0) {
      await this.envService.waitUser();
    }

    this.currentSelection = this.envService.getUsername();
    this.selectionOptions = [...this.envService.getUserArr()];

    const groupInfo = this.envService.getGroupInfo();
    for (let group in groupInfo) {
      for (let user of groupInfo?.[group] ?? []) {
        if (this.selectionOptions.includes(user.user)) continue;

        this.selectionOptions.push(user.user);
      }
    }

    for (let group in groupInfo) {
      this.selectionOptions.push(`${group} (group)`);
    }

    if (history.state.activeTab) {
      this.activeTab = history.state.activeTab;
    } else {
      this.setTab("submissions");
    }
  }

  // Protected Functions

  protected clickSubmission(event: Event): void {
    event.stopPropagation();

    if (!this.expandSidebar) {
      this.expandSidebar = true;
      this.submissionExpanded = true;
    } else {
      this.submissionExpanded = !this.submissionExpanded;
    }
  }

  protected enableSidebar(): void {
    this.expandSidebar = true;
  }

  protected disableSidebar(): void {
    this.expandSidebar = false;
  }

  // Fall back to saved bundles if the first load fails.
  protected onSubmissionsLoading(loading: boolean): void {
    if (loading || !this.init) return;

    this.init = false;
    if (this.submissions.getError !== "") this.activeTab = "bundles";
  }

  protected setTab(tab: string): void {
    if (this.activeTab === tab) return;
    this.activeTab = tab;

    this.envService.checkAuth("/my-profile");
  }
}
