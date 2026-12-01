import { Component, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { faTrash } from "@fortawesome/free-solid-svg-icons";
import { EnvService } from "@app/env-service/env.service";
import { StixService } from "@app/stix-service.service";

/**
 * One row of the advanced filters on the query view. TaxiiQueryComponent creates the rows
 * dynamically and reads `type`, `attribute`, `sign` and `value` from each one to build the query.
 */
@Component({
  selector: "app-additional-filters",
  templateUrl: "./additional-filters.component.html",
  styleUrls: ["./additional-filters.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AdditionalFiltersComponent implements OnInit {
  /** Identifies this row to the parent, which sets it when it creates the row */
  public unique_key = 0;
  /** Set by the parent: `remove` deletes a row, `queryParams.type` is the selected object types */
  public parentRef: { remove(key: number): void; queryParams: { type: string[] } } | undefined;
  public type = "";
  public attribute = "";
  public value: string | Date | null | undefined;
  public sign = "";

  protected readonly faTrash = faTrash;

  protected attributes: string[] = [];
  protected signs: string[] = [">=", "<=", "="];

  protected readonly types: string[] = [
    "created by",
    "top-level property",
    "top-level property of type list",
    "property within nested structures",
    "relationships",
    "calculations",
  ];

  protected identityList: { id: string; name?: string }[] = [];

  private readonly relationshipPropertyList: { key: string; value: string[] }[] = [
    {
      key: "network-traffic",
      value: ["dst_ref", "encapsulated_by_ref", "encapsulates_refs", "src_ref"],
    },
    {
      key: "malware-analysis",
      value: [
        "analysis_sco_refs",
        "host_vm_ref",
        "installed_software_refs",
        "operating_system_ref",
        "sample_ref",
      ],
    },
    {
      key: "email-message",
      value: ["bcc_refs", "cc_refs", "from_ref", "raw_email_ref", "to_refs"],
    },
    { key: "email-address", value: ["belongs_to_ref"] },
    { key: "ipv4-addr", value: ["belongs_to_refs", "resolves_to_refs"] },
    { key: "ipv6-addr", value: ["belongs_to_refs", "resolves_to_refs"] },
    {
      key: "process",
      value: [
        "child_refs",
        "creator_user_ref",
        "image_ref",
        "opened_connections_refs",
        "parent_ref",
      ],
    },
    { key: "directory", value: ["contains_refs"] },
    { key: "file", value: ["contains_refs", "content_ref"] },
    { key: "identity", value: ["created_by_ref"] },
    { key: "windows-registry-key", value: ["created_by_ref", "creator_user_ref"] },
    { key: "language-content", value: ["object_ref"] },
    { key: "grouping", value: ["object_refs"] },
    { key: "note", value: ["object_refs"] },
    { key: "observed-data", value: ["object_refs"] },
    { key: "opinion", value: ["object_refs"] },
    { key: "report", value: ["object_refs"] },
    { key: "sighting", value: ["observed_data_refs", "sighting_of_ref", "where_sighted_refs"] },
    { key: "malware", value: ["operating_system_ref", "operating_system_refs", "sample_refs"] },
    { key: "domain-name", value: ["resolves_to_refs"] },
    { key: "relationship", value: ["source_ref", "target_ref"] },
    { key: "network-traffic", value: ["src_ref"] },
  ];

  private readonly calculationPropertyList: string[] = [
    "confidence",
    "modified",
    "number",
    "src_port",
    "dst_port",
    "valid_until",
    "valid_from",
  ];

  private readonly tier1PropertyList: string[] = [
    "account_type",
    "confidence",
    "context",
    "data_type",
    "dst_port",
    "encryption_algorithm",
    "identity_class",
    "name",
    "number",
    "option",
    "pattern",
    "pattern_type",
    "primary_motivation",
    "region",
    "relationship_type",
    "resource_level",
    "results",
    "revoked",
    "src_port",
    "sophistication",
    "subject",
    "value",
  ];

  private readonly tier2PropertyList: string[] = [
    "aliases",
    "architecture_executions_envs",
    "capabilities",
    "extension_types",
    "implementation_languages",
    "indicator_types",
    "infrastructure_types",
    "labels",
    "malware_types",
    "personal_motivations",
    "report_types",
    "roles",
    "secondary_motivations",
    "sectors",
    "threat_actor_types",
    "tool_types",
  ];

  private readonly tier3PropertyList: string[] = [
    "address_family",
    "external_id",
    "MD5",
    "SHA-1",
    "SHA-256",
    "SHA-512",
    "SHA3-256",
    "SHA3-512",
    "SSDEEP",
    "TLSH",
    "integrity_level",
    "pe_type",
    "phase_name",
    "service_status",
    "service_type",
    "socket_type",
    "source_name",
    "start_type",
    "tlp",
  ];

  constructor(
    private readonly stixService: StixService,
    private readonly envService: EnvService,
  ) {}

  /**
   * Load the identities offered by the "created by" filter from local storage. On the AIS and
   * default servers the configured additional identities are appended.
   */
  public ngOnInit(): void {
    const idStorage = localStorage.getItem("identities");
    if (idStorage) {
      try {
        this.identityList = JSON.parse(idStorage).arr;
        if (
          this.stixService.taxiiServerType == "ais" ||
          this.stixService.taxiiServerType == "default"
        ) {
          this.envService.getConfig("additionalIdentities").forEach((identity) => {
            const found = this.identityList.find((ident) => ident.id == identity.id);

            if (!found) this.identityList.push(identity);
          });
        }
      } catch (e) {
        console.error("Error parsing saved identities with message: ", e);
      }
    }
  }

  /**
   * Refresh the attribute and sign choices after the match type or attribute changes, and clear
   * the value.
   *
   * - relationships: the reference properties of the object types selected in the parent query, or
   *   of every type when none is selected
   * - calculations: `>=` or `<=`, fixed to `>=` for `valid_until` and to `<=` for `valid_from`
   * - every other match type: `=`
   * @param selection the match type just picked; the current `type` is checked as well
   */
  protected updateOptions(selection: string) {
    if (selection === "created by" || this.type === "created by") {
      this.sign = "=";
    }
    if (selection === "relationships" || this.type === "relationships") {
      this.attributes = [];
      if ((this.parentRef?.queryParams.type.length ?? 0) > 0) {
        this.parentRef?.queryParams.type.forEach((t) => {
          let index = this.relationshipPropertyList.findIndex((i) => i.key === t);
          if (index > -1) {
            this.attributes = this.attributes.concat(this.relationshipPropertyList[index].value);
          }
        });
      } else {
        this.relationshipPropertyList.forEach((t) => {
          this.attributes = this.attributes.concat(t.value);
        });
      }

      this.attributes = this.attributes.concat(["marking_ref", "object_marking_refs"]);
      this.attributes.sort((left, right) => left.localeCompare(right));

      this.sign = "=";
    }

    if (selection === "calculations" || this.type === "calculations") {
      this.signs = [">=", "<="];
      this.attributes = this.calculationPropertyList;
      if (this.attribute === "valid_until") {
        this.sign = ">=";
      }

      if (this.attribute === "valid_from") {
        this.sign = "<=";
      }
    }

    if (selection === "top-level property" || this.type === "top-level property") {
      this.attributes = this.tier1PropertyList;
      this.sign = "=";
    }

    if (
      selection === "top-level property of type list" ||
      this.type === "top-level property of type list"
    ) {
      this.attributes = this.tier2PropertyList;
      this.sign = "=";
    }

    if (
      selection === "property within nested structures" ||
      this.type === "property within nested structures"
    ) {
      this.attributes = this.tier3PropertyList;
      this.sign = "=";
    }

    this.value = null;
  }

  /**
   * Ask the parent query component to remove this row
   */
  protected remove_me() {
    console.info("unique_key is: ", this.unique_key);
    this.parentRef?.remove(this.unique_key);
  }
}
