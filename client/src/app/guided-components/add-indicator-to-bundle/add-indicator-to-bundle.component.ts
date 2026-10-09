import { HttpClient } from "@angular/common/http";
import { Component, Input, OnInit, SimpleChanges, ChangeDetectionStrategy } from "@angular/core";
import { faTrash } from "@fortawesome/free-solid-svg-icons";
import { EnvService } from "@app/env-service/env.service";
import { GuidedService } from "@app/guided.service";
import { StixService } from "@app/stix-service.service";
import { type StixObject } from "../../types/stix";

@Component({
  selector: "app-add-indicator-to-bundle",
  templateUrl: "./add-indicator-to-bundle.component.html",
  styleUrls: ["./add-indicator-to-bundle.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AddIndicatorToBundleComponent implements OnInit {
  @Input() evidenceId: any;

  faTrash = faTrash;

  pendingObjects: StixObject[] = [];
  stixObjects: GuidedService["stixObjects"] = [];
  rownumber: number = -1;
  objnumber: number = -1;
  requestObj: { evidenceId: unknown; format: string } | null = null;
  addingStixToPending = false;

  constructor(
    public guidedService: GuidedService,
    public stixService: StixService,
    public httpClient: HttpClient,
    private envService: EnvService,
  ) {}

  ngOnChanges(_changes: SimpleChanges) {
    this.requestObj = {
      evidenceId: this.evidenceId,
      format: "json",
    };
  }

  ngOnInit(): void {
    this.stixObjects = this.guidedService.stixObjects;
  }

  getStixObjectID(type: string): string {
    type = type.toLowerCase();
    type = type.replaceAll(" ", "-");

    return type;
  }

  removeObject(objId: string) {
    const index = this.pendingObjects.findIndex((o) => o.id === objId);
    if (index >= 0) {
      this.pendingObjects.splice(index, 1);
    }
  }

  changeShow(objIndex: number, rowIndex: number): void {
    if (objIndex == this.objnumber && rowIndex == this.rownumber) {
      this.rownumber = -1;
    } else {
      this.objnumber = objIndex;
      this.rownumber = rowIndex;
    }
  }

  addToBundle() {
    this.pendingObjects.forEach((o) => {
      this.stixService.addComponent(o);
    });
  }

  getComponentPatternValue(component: { pattern?: unknown }, type: string | null = null) {
    if (typeof component.pattern !== "string") return "";
    let pattern: string = component.pattern;
    {
      if (pattern[0] === "[") {
        pattern = pattern.substring(1, pattern.length - 1);
      }
      let patterns = pattern.split(" = ");
      let value = patterns[1]?.trim() ?? "";
      if (value[0] === "'") {
        value = value.substring(1, value.length - 1);
      }

      if (value.length > 30 && type === "short") {
        return value.slice(0, 30) + "...";
      }
      return value;
    }
  }
}
