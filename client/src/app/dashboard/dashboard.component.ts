import { Component, ViewChild, ChangeDetectionStrategy } from "@angular/core";
import { Router } from "@angular/router";
import {
  faArrowRight,
  faCheck,
  faCircle,
  faClock,
  faCloudUploadAlt,
  faDownload,
  faFileAlt,
  faGlasses,
  faPlus,
  faUndo,
} from "@fortawesome/free-solid-svg-icons";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { ChartConfiguration, ChartType } from "chart.js";
import { BaseChartDirective } from "ng2-charts";
import { EnvService } from "../env-service/env.service";
import { MispSubmissionComponent } from "../misp-submission/misp-submission.component";
import { StixService } from "../stix-service.service";
import { SubmissionsService } from "../submissions-service/submissions.service";
import { TaxiiService } from "../taxii-service/taxii.service";
import { BundleComponentComponent } from "./dashboard-components/bundle-component/bundle-component.component";
import { SubmissionComponentComponent } from "./dashboard-components/submission-component/submission-component.component";

@Component({
  selector: "app-dashboard",
  templateUrl: "./dashboard.component.html",
  styleUrls: ["./dashboard.component.css", "../app.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class DashboardComponent {
  @ViewChild(SubmissionComponentComponent) submissionComponent?: SubmissionComponentComponent;
  @ViewChild(BundleComponentComponent) bundleComponent?: BundleComponentComponent;
  @ViewChild(BaseChartDirective, { static: true }) chart?: BaseChartDirective;
  @ViewChild(MispSubmissionComponent) mispSubmissionComponent?: MispSubmissionComponent;

  // Private Variables
  private dataLoading = false;

  // Public Variables
  protected faUndo = faUndo;
  protected faPlus = faPlus;
  protected faArrowRight = faArrowRight;
  protected faCircle = faCircle;
  protected faGlasses = faGlasses;
  protected faCloudUploadAlt = faCloudUploadAlt;
  protected faClock = faClock;
  protected faStop = faFileAlt;
  protected faCheck = faCheck;
  protected faDownload = faDownload;

  protected env: string = "";
  protected currentSelection: string = "";
  protected taxiiServerSelection: string = "";

  protected selectionOptions: string[] = [];
  protected taxiiOptions: string[] = [];

  protected submissionStatus: any = {
    complete: 0,
    pending: 0,
    unknown: 0,
    total: 0,
  };

  protected submissionLoading: boolean = false;
  protected bundleLoading: boolean = false;

  protected submissionData: ChartConfiguration["data"] = {
    labels: [],
    datasets: [],
  };

  protected chartType: ChartType = "line";

  protected submissionDataOptions: ChartConfiguration["options"] = {
    maintainAspectRatio: false,
    responsive: true,
    layout: {
      // padding: 0,
      autoPadding: false,
      padding: {
        top: 20,
        right: 0,
      },
    },
    elements: {
      line: {
        tension: 0.4,
      },
    },
    hover: {
      mode: "nearest",
      intersect: false,
    },
    scales: {
      // We use this empty structure as a placeholder for dynamic theming.
      y: {
        // offset: false,
        ticks: {
          display: false,
          padding: 0,
        },
        grid: {
          display: false,
          drawOnChartArea: false,
          drawTicks: false,
        },
        border: {
          display: false,
        },
      },
      x: {
        // offset: false,
        ticks: {
          display: false,
          padding: 0,
        },
        grid: {
          display: false,
          drawOnChartArea: false,
          drawTicks: false,
        },
        border: {
          display: false,
        },
      },
    },

    plugins: {
      legend: { display: false },
      tooltip: {
        mode: "nearest",
        intersect: false,
      },
    },
  };

  constructor(
    private readonly stixService: StixService,
    private readonly envService: EnvService,
    private readonly submissions: SubmissionsService,
    private readonly modalService: NgbModal,
    private readonly router: Router,
    protected readonly taxiiService: TaxiiService,
  ) {}

  // Public Functions

  public async ngOnInit(): Promise<void> {
    this.scrollToTop();

    this.env = this.envService.getConfig("env");
    this.taxiiOptions = this.envService.getConfig("taxii_servers");

    this.taxiiServerSelection = this.taxiiService.getSelectedTaxiiServer();

    this.getUsers();
    this.getSubmissionData(false);
  }

  // Protected Functions

  protected dismissModal(): void {
    this.modalService.dismissAll();
  }

  protected async getSubmissionData(checkAuth: boolean): Promise<void> {
    if (this.dataLoading) return;

    if (checkAuth) {
      await this.envService.checkAuth("/home");
    }

    try {
      this.dataLoading = true;

      const result = await this.submissions.aggregateSubmissions(this.currentSelection);

      this.submissionStatus.complete = result.data.status.complete;
      this.submissionStatus.pending = result.data.status.pending;
      this.submissionStatus.total = result.data.total;
      this.submissionStatus.unknown = result.data.status.unknown;

      const labels: string[] = [];
      const dataEntry = {
        data: [] as number[],
        label: "Submissions",
        fill: "origin",
        pointRadius: 0,
        backgroundColor: "rgba(54, 162, 235, 0.5)",
        borderColor: "rgb(54, 162, 235)",
      };

      result.data.day.forEach((entry: { date: string; count: number }) => {
        const date = new Date(entry.date);
        const options: Intl.DateTimeFormatOptions = {
          timeZone: "UTC",
          month: "short",
          day: "2-digit",
          year: "numeric",
        };
        labels.push(new Intl.DateTimeFormat("en-US", options).format(date));
        dataEntry.data.push(entry.count);
      });

      this.submissionData.datasets = [dataEntry];

      this.submissionData.labels = [...labels];

      this.dataLoading = false;

      this.chart?.render();
    } catch {
      this.submissionData.labels = [];
      this.submissionData.datasets = [];
      this.submissionStatus.complete = 0;
      this.submissionStatus.pending = 0;
      this.submissionStatus.total = 0;
      this.submissionStatus.unknown = 0;
      this.dataLoading = false;

      this.chart?.render();
    }
  }

  protected openModal(modal: unknown): void {
    this.modalService.open(modal).result.finally(() => {});
  }

  protected async refresh(): Promise<void> {
    await this.envService.checkAuth("/home");
    this.getSubmissionData(false);
    this.getSubmissions();
    this.getBundles();
    this.getMispSubmissions();
  }

  protected async serverSettingsChanged(): Promise<void> {
    await this.envService.checkAuth("/home");
    await this.taxiiService.connect(this.taxiiServerSelection);
  }

  protected startNewBundle(): void {
    this.modalService.dismissAll();
    this.stixService.clearBundle();
    this.router.navigate(["/", "bundle"]);
  }

  protected updateLoading(type: string, e: boolean) {
    switch (type) {
      case "submission":
        this.submissionLoading = e;
        break;
      case "bundle":
        this.bundleLoading = e;
        break;
    }
  }

  // Private Functions

  private getBundles(): void {
    this.bundleComponent?.getBundles();
  }

  private getMispSubmissions(): void {
    this.mispSubmissionComponent?.onUserChange();
  }

  private getSubmissions(): void {
    this.submissionComponent?.getSubmissions();
  }

  private async getUsers() {
    if (this.envService.getUserArr().length === 0) {
      await this.envService.waitUser();
    }

    this.currentSelection = this.envService.getUsername();
    this.selectionOptions = this.envService.getUserArr();

    let groupInfo = this.envService.getGroupInfo();

    for (let group in groupInfo) {
      for (let user of groupInfo[group]) {
        if (this.selectionOptions.includes(user.user)) continue;

        this.selectionOptions.push(user.user);
      }
    }

    for (let group in groupInfo) {
      this.selectionOptions.push(`${group} (group)`);
    }
  }

  private scrollToTop(): void {
    window.scroll({
      top: 0,
      left: 0,
      behavior: "smooth",
    });
  }
}
