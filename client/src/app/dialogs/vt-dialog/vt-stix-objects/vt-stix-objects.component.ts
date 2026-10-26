import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { StixService } from "@app/stix-service.service";
import { IndicatorGroup } from "../vt-dialog.types";

/** The dialog's STIX Objects tab: one collapsible card per searched indicator, its objects
 *  grouped by STIX type. Selection state belongs to the dialog (it also drives indicator
 *  rebuilds and the confirmed bundle); this tab only owns what is expanded and shown. */
@Component({
  selector: "app-vt-stix-objects",
  imports: [CommonModule, FormsModule],
  templateUrl: "./vt-stix-objects.component.html",
  styleUrls: ["./vt-stix-objects.component.css", "../results/vt-results.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class VtStixObjectsComponent implements OnChanges {
  @Input({ required: true }) groups!: IndicatorGroup[];
  @Input() selectAll = false;
  @Input() selectedIds: string[] = [];
  @Output() selectAllChange = new EventEmitter<void>();
  @Output() objectToggle = new EventEmitter<string>();
  @Output() groupToggle = new EventEmitter<IndicatorGroup>();

  protected showId = "";
  /** Categories start collapsed, so track the ones the user opened. */
  private expandedCategories: Set<string> = new Set();
  private collapsedIndicators: Set<string> = new Set();

  constructor(private readonly stixService: StixService) {}

  ngOnChanges(changes: SimpleChanges): void {
    // Drop a JSON panel left open on an object that no longer exists.
    if (changes["groups"] && this.showId) {
      const stillShown = this.groups.some((g) =>
        g.types.some((t) => t.objects.some((o) => o.id === this.showId)),
      );
      if (!stillShown) this.showId = "";
    }
  }

  protected isSelected(id: string): boolean {
    return this.selectedIds?.includes(id);
  }

  protected changeShow(id: string) {
    if (this.showId === id) {
      this.showId = "";
      return;
    }

    this.showId = id;
  }

  protected toggleCategory(categoryKey: string) {
    if (this.expandedCategories.has(categoryKey)) {
      this.expandedCategories.delete(categoryKey);
    } else {
      this.expandedCategories.add(categoryKey);
    }
  }

  protected isCategoryCollapsed(categoryKey: string): boolean {
    return !this.expandedCategories.has(categoryKey);
  }

  protected toggleIndicatorSection(key: string) {
    if (this.collapsedIndicators.has(key)) {
      this.collapsedIndicators.delete(key);
    } else {
      this.collapsedIndicators.add(key);
    }
  }

  protected isIndicatorCollapsed(key: string): boolean {
    return this.collapsedIndicators.has(key);
  }

  protected getComponentDisplay(component: any): string {
    if (component.type) {
      let componentDisplay = "";
      switch (component.type) {
        case "malware-analysis": {
          componentDisplay = component.id;
          break;
        }
        case "artifact": {
          if (component.payload_bin) componentDisplay = component.payload_bin;
          else componentDisplay = component.url;
          break;
        }
        case "autonomous-system": {
          componentDisplay = `${component.number} ${component.name ? "(" + component.name + ")" : ""}`;
          break;
        }
        case "directory": {
          componentDisplay = component.path;
          break;
        }
        case "email-message": {
          componentDisplay = `${component.subject ? component.subject : `No Subject Included: (${component.id})`}`;
          break;
        }
        case "file": {
          if (component.name) componentDisplay = component.name;
          else if (component.hashes)
            componentDisplay = `${Object.keys(component.hashes)[0]}: ${component.hashes[Object.keys(component.hashes)[0]]}`;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "domain-name":
        case "email-addr":
        case "url":
        case "ipv4-addr":
        case "ipv6-addr":
        case "mac-addr": {
          componentDisplay = component.value;
          break;
        }
        case "mutex":
        case "software": {
          componentDisplay = component.name;
          break;
        }
        case "process": {
          if (component.pid) componentDisplay = component.pid;
          else if (component.cwd) componentDisplay = component.cwd;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "relationship": {
          if (component.source_ref && component.target_ref) {
            let sourceRefObject = this.stixService.bundle.objects.filter(
                (obj) => obj.id === component.source_ref,
              ),
              targetRefObject = this.stixService.bundle.objects.filter(
                (obj) => obj.id === component.target_ref,
              );
            if (sourceRefObject.length > 0 && targetRefObject.length > 0)
              componentDisplay = `${this.getComponentDisplay(sourceRefObject[0])} -> ${this.getComponentDisplay(targetRefObject[0])}`;
            else componentDisplay = `<NO NAME> (${component.id})`;
          } else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "user-account": {
          if (component.user_id) componentDisplay = component.user_id;
          else if (component.account_login) componentDisplay = component.account_login;
          else if (component.display_name) componentDisplay = component.display_name;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "windows-registry-key": {
          if (component.key) componentDisplay = component.key;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        case "x509-certificate": {
          if (component.subject) componentDisplay = component.subject;
          else if (component.serial_number) componentDisplay = component.serial_number;
          else if (component.hashes)
            componentDisplay = `${Object.keys(component.hashes)[0]}: ${component.hashes[Object.keys(component.hashes)[0]]}`;
          else if (component.issuer) componentDisplay = component.issuer;
          else componentDisplay = `<NO NAME> (${component.id})`;
          break;
        }
        default:
          return component.name ? component.name : `<NO NAME> (${component.id})`;
      }

      return componentDisplay;
    } else return component.name ? component.name : "<NO NAME>";
  }
}
