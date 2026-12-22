import { isStixObject, type StixObject } from "../../types/stix";
import { isJsonObject, type JsonObject } from "../../types/domain";
import { Component, Input, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import {
  faInfoCircle,
  faPlus,
  faTrash,
  faAngleDown,
  faAngleUp,
  faCheck,
} from "@fortawesome/free-solid-svg-icons";
import {
  AccessPrivilege,
  acs_enums,
  AcsConfig,
  Destination,
  FurtherSharing,
  PrivilegeScope,
} from "../analyst1-dialog/acs-types";
import { v4 as uuid } from "uuid";
import { StixService } from "@app/stix-service.service";
import { TaxiiService } from "@app/taxii-service/taxii.service";
import { EnvService } from "@app/env-service/env.service";
import { MatAutocompleteModule } from "@angular/material/autocomplete";
import { TLP20_OPTIONS } from "@app/tlpMarkingDef";
import { STIX_OBJECTS_LIST } from "@app/models/stix-objects";

type EditorConfig = Required<Omit<AcsConfig, "destination_list">> & {
  destination_list: Destination[];
};
type StringListProperty =
  | "entity"
  | "permitted_nationalities"
  | "permitted_organizations"
  | "shareability"
  | "sharing_scope";
type AcsDetails = JsonObject & {
  control_set: JsonObject & {
    classification?: string;
    formal_determination?: string[];
    shareability?: string[];
    permitted_nationalities?: string[];
  };
  policy_reference?: string;
  identifier?: string;
  create_date_time?: string;
  responsible_entity_custodian?: string;
  responsible_entity_originator?: string;
  authority_reference?: string[];
  access_privilege?: AccessPrivilege[];
  further_sharing?: FurtherSharing[];
};
type AcsMarking = StixObject & { extensions: Record<string, AcsDetails> };

function enumValues<T extends string>(value: unknown, allowed: readonly T[]): T[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is T =>
          typeof item === "string" && (allowed as readonly string[]).includes(item),
      )
    : [];
}

function readPrivileges(value: unknown): AccessPrivilege[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isJsonObject).flatMap((item): AccessPrivilege[] => {
    const action = acs_enums.privilege_action.find((entry) => entry === item["privilege_action"]);
    const effect = item["rule_effect"];
    if (!action || (effect !== "permit" && effect !== "deny")) return [];
    const scope = item["privilege_scope"];
    const privilege: AccessPrivilege = { privilege_action: action, rule_effect: effect };
    if (isJsonObject(scope)) {
      privilege.privilege_scope = {};
      if (Array.isArray(scope["entity"]))
        privilege.privilege_scope.entity = enumValues(scope["entity"], acs_enums.entity);
      if (Array.isArray(scope["permitted_nationalities"]))
        privilege.privilege_scope.permitted_nationalities = enumValues(
          scope["permitted_nationalities"],
          acs_enums.permitted_nationalities,
        );
      if (Array.isArray(scope["permitted_organizations"]))
        privilege.privilege_scope.permitted_organizations = enumValues(
          scope["permitted_organizations"],
          acs_enums.permitted_organizations,
        );
      if (Array.isArray(scope["shareability"]))
        privilege.privilege_scope.shareability = enumValues(
          scope["shareability"],
          acs_enums.shareability,
        );
    }
    return [privilege];
  });
}

function readFurtherSharing(value: unknown): FurtherSharing[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isJsonObject).flatMap((item): FurtherSharing[] => {
    const effect = item["rule_effect"];
    if (effect !== "permit" && effect !== "deny") return [];
    return [
      {
        rule_effect: effect,
        sharing_scope: enumValues(item["sharing_scope"], acs_enums.sharing_scope),
      },
    ];
  });
}

@Component({
  selector: "app-acs-dialog",
  templateUrl: "./acs-dialog.component.html",
  styleUrls: ["../../bundle/bundle.component.css", "./acs-dialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AcsDialogComponent {
  @Input() public custom: boolean = false;
  @Input() public customAcs: Record<string, AcsDetails> = {};
  protected readonly acsErrors = {
    destination: "Destination must be filled",
    classification: "Classification must be filled",
    formal_determination: "Formal Determination must be selected",
    usage_permission: "",
    further_sharing: "",
  };

  protected configureOption: boolean = false;

  private readonly customFields = {
    nationalities: [] as string[],
  };

  protected acsMarkingConfig: EditorConfig = {
    destination: "",
    destination_list: [],
    classification: "",
    formal_determination: "",
    usage_permissions: "Deny",
    control_shareability: [],
    privilege_action: "",
    usage_rule_effect: "",
    entity: "",
    entity_list: [],
    permitted_nationalities: "",
    permitted_nationalities_list: [],
    permitted_organizations: "",
    permitted_organizations_list: [],
    shareability: "",
    shareability_list: [],
    further_sharing: "Deny",
    sharing_scope: "",
    sharing_scope_list: [],
    further_rule_effect: "",
    access_privilege_list: [
      {
        privilege_action: "CISAUSES",
        rule_effect: "permit",
        privilege_scope: {
          entity: ["ALL"],
          permitted_nationalities: ["ALL"],
          permitted_organizations: ["ALL"],
          shareability: ["ALL"],
        },
      },
    ],
    further_sharing_list: [
      {
        sharing_scope: ["USA.USG"],
        rule_effect: "permit",
      },
    ],
  };

  private readonly defaultAcsMarkingConfig: EditorConfig = {
    destination: "",
    destination_list: [],
    classification: "U",
    formal_determination: "",
    usage_permissions: "Deny",
    privilege_action: "",
    usage_rule_effect: "",
    control_shareability: [],
    entity: "",
    entity_list: [],
    permitted_nationalities: "",
    permitted_nationalities_list: [],
    permitted_organizations: "",
    permitted_organizations_list: [],
    shareability: "",
    shareability_list: [],
    further_sharing: "Deny",
    sharing_scope: "",
    sharing_scope_list: [],
    further_rule_effect: "",
    access_privilege_list: [
      {
        privilege_action: "CISAUSES",
        rule_effect: "permit",
        privilege_scope: {
          entity: ["ALL"],
          permitted_nationalities: ["ALL"],
          permitted_organizations: ["ALL"],
          shareability: ["ALL"],
        },
      },
    ],
    further_sharing_list: [
      {
        sharing_scope: ["USA.USG"],
        rule_effect: "permit",
      },
    ],
  };

  protected readonly enableAddValue = {
    entity_list: false,
    permitted_nationalities_list: false,
    permitted_organizations_list: false,
    shareability_list: false,
    sharing_scope_list: false,
  };

  protected readonly enableObj = {
    access_privilege: false,
    further_sharing: false,
  };

  protected readonly access_privilege_collapse: boolean[] = [];
  protected readonly further_sharing_collapse: boolean[] = [];

  protected readonly acs_enums = acs_enums;
  protected acsIsValid: boolean = false;
  private isResetNeeded: boolean = false;

  protected showAccessPriv: boolean = false;
  protected showFurtherSharing: boolean = false;

  protected readonly faInfoCircle = faInfoCircle;
  protected readonly faPlus = faPlus;
  protected readonly faTrash = faTrash;
  protected readonly faAngleDown = faAngleDown;
  protected readonly faAngleUp = faAngleUp;
  protected readonly faCheck = faCheck;

  private readonly formalDeterminationOptions: string[] = [
    "INFORMATION-DIRECTLY-RELATED-TO-CYBERSECURITY-THREAT",
    "FOUO",
    "AIS",
    "PUBREL",
  ];
  protected filteredFormalDeterminationOptions: string[] = [];
  protected selectedFormalDeterminations: string[] = [
    "INFORMATION-DIRECTLY-RELATED-TO-CYBERSECURITY-THREAT",
  ];
  protected formalDeterminationText: string = "";

  private readonly destinationOptions: Destination[] = [...acs_enums.destination];
  private readonly filteredDestinationOptions: Destination[] = [];

  protected destinationDisabledProp = {
    shareability: false,
    furtherSharing: false,
    furtherSharingOption: false,
    accessPrivilege: false,
    accessPrivilegeOption: false,
    formalDetermination: false,
  };

  protected isLoading: boolean = false;

  private readonly currentDestination: (boolean | string | null)[] = ["Federal", null, null, null];

  constructor(
    private readonly activeModal: NgbActiveModal,
    protected readonly stixService: StixService,
    protected readonly taxiiService: TaxiiService,
    private readonly envService: EnvService,
    private readonly matAutocomplete: MatAutocompleteModule,
  ) {}

  public ngOnInit(): void {
    this.filterFormalDetermination();

    this.prepopulateAcsForm();
    this.showAccessPriv = false;
    this.showFurtherSharing = false;
    if (!this.custom) {
      this.updateDestination();
    }
  }

  protected updateDestination(): void {
    this.destinationDisabledProp = {
      shareability: false,
      furtherSharing: false,
      furtherSharingOption: false,
      accessPrivilege: false,
      accessPrivilegeOption: false,
      formalDetermination: false,
    };

    switch (this.acsMarkingConfig.destination) {
      case "":
        return;
      case "Federal":
        this.acsMarkingConfig.control_shareability = [];
        this.acsMarkingConfig.access_privilege_list.forEach((acl) => {
          acl.privilege_action = "ANONYMOUSACCESS";
          acl.rule_effect = "deny";
          delete acl.privilege_scope?.shareability;

          this.acsMarkingConfig.usage_permissions = "Deny";
          this.acsMarkingConfig.further_sharing = "Deny";
        });
        break;
      case "Federal, Public (TLP:CLEAR)":
        this.selectedFormalDeterminations = [
          "INFORMATION-DIRECTLY-RELATED-TO-CYBERSECURITY-THREAT",
          "PUBREL",
        ];
        this.acsMarkingConfig.usage_permissions = "Permit";
        this.acsMarkingConfig.further_sharing = "Permit";
        this.acsMarkingConfig.control_shareability = [];
        this.acsMarkingConfig.further_sharing_list = [];

        this.acsMarkingConfig.access_privilege_list.forEach((acl) => {
          acl.privilege_action = "ANONYMOUSACCESS";
          acl.rule_effect = "permit";
          delete acl.privilege_scope?.shareability;
        });
        break;
      case "Federal, Public (TLP:GREEN)":
        this.selectedFormalDeterminations = this.selectedFormalDeterminations.filter(
          (elem) => elem != "PUBREL",
        );

        if (this.selectedFormalDeterminations.length === 0)
          this.selectedFormalDeterminations.push(
            "INFORMATION-DIRECTLY-RELATED-TO-CYBERSECURITY-THREAT",
          );

        this.acsMarkingConfig.usage_permissions = "Deny";
        this.acsMarkingConfig.further_sharing = "Permit";
        this.acsMarkingConfig.control_shareability = ["AIS"];
        this.acsMarkingConfig.further_sharing_list = [];

        this.acsMarkingConfig.access_privilege_list.forEach((acl) => {
          acl.privilege_action = "ANONYMOUSACCESS";
          acl.rule_effect = "deny";
          delete acl.privilege_scope?.shareability;
        });
        break;
      case "Federal, Public (TLP:AMBER)":
        this.selectedFormalDeterminations = this.selectedFormalDeterminations.filter(
          (elem) => elem != "PUBREL",
        );

        if (this.selectedFormalDeterminations.length === 0)
          this.selectedFormalDeterminations.push(
            "INFORMATION-DIRECTLY-RELATED-TO-CYBERSECURITY-THREAT",
          );

        this.acsMarkingConfig.usage_permissions = "Deny";
        this.acsMarkingConfig.further_sharing = "Deny";
        this.acsMarkingConfig.control_shareability = ["AIS"];

        this.acsMarkingConfig.further_sharing_list = [
          {
            sharing_scope: ["NONFED"],
            rule_effect: "permit",
          },
        ];

        this.acsMarkingConfig.access_privilege_list.forEach((acl) => {
          acl.privilege_action = "ANONYMOUSACCESS";
          acl.rule_effect = "deny";
          delete acl.privilege_scope?.shareability;
        });
        break;
      case "Federal, CISCP (TLP:GREEN)":
        this.selectedFormalDeterminations = this.selectedFormalDeterminations.filter(
          (elem) => elem !== "PUBREL",
        );

        if (this.selectedFormalDeterminations.length === 0)
          this.selectedFormalDeterminations.push(
            "INFORMATION-DIRECTLY-RELATED-TO-CYBERSECURITY-THREAT",
          );

        this.acsMarkingConfig.usage_permissions = "Deny";
        this.acsMarkingConfig.further_sharing = "Permit";
        this.acsMarkingConfig.control_shareability = ["CISCP"];
        this.acsMarkingConfig.further_sharing_list = [];

        this.acsMarkingConfig.access_privilege_list.forEach((acl) => {
          acl.privilege_action = "ANONYMOUSACCESS";
          acl.rule_effect = "deny";
          delete acl.privilege_scope?.shareability;
        });
        break;
      case "Federal, CISCP (TLP:AMBER)":
        this.selectedFormalDeterminations = this.selectedFormalDeterminations.filter(
          (elem) => elem !== "PUBREL",
        );
        if (this.selectedFormalDeterminations.length === 0)
          this.selectedFormalDeterminations.push(
            "INFORMATION-DIRECTLY-RELATED-TO-CYBERSECURITY-THREAT",
          );

        this.acsMarkingConfig.usage_permissions = "Deny";
        this.acsMarkingConfig.further_sharing = "Deny";
        this.acsMarkingConfig.control_shareability = ["CISCP"];

        this.acsMarkingConfig.further_sharing_list = [
          {
            sharing_scope: ["NONFED"],
            rule_effect: "permit",
          },
        ];

        this.acsMarkingConfig.access_privilege_list.forEach((acl) => {
          acl.privilege_action = "ANONYMOUSACCESS";
          acl.rule_effect = "deny";
          delete acl.privilege_scope?.shareability;
        });
        break;
      case "Federal, Public, CISCP (TLP:GREEN)":
        this.selectedFormalDeterminations = this.selectedFormalDeterminations.filter(
          (elem) => elem !== "PUBREL",
        );
        if (this.selectedFormalDeterminations.length === 0)
          this.selectedFormalDeterminations.push(
            "INFORMATION-DIRECTLY-RELATED-TO-CYBERSECURITY-THREAT",
          );

        this.acsMarkingConfig.usage_permissions = "Deny";
        this.acsMarkingConfig.further_sharing = "Permit";
        this.acsMarkingConfig.control_shareability = ["AIS", "CISCP"];
        this.acsMarkingConfig.further_sharing_list = [];

        this.acsMarkingConfig.access_privilege_list.forEach((acl) => {
          acl.privilege_action = "ANONYMOUSACCESS";
          acl.rule_effect = "deny";
          delete acl.privilege_scope?.shareability;
        });
        break;
      case "Federal, Public, CISCP (TLP:AMBER)":
        this.selectedFormalDeterminations = this.selectedFormalDeterminations.filter(
          (elem) => elem !== "PUBREL",
        );
        if (this.selectedFormalDeterminations.length === 0)
          this.selectedFormalDeterminations.push(
            "INFORMATION-DIRECTLY-RELATED-TO-CYBERSECURITY-THREAT",
          );

        this.acsMarkingConfig.usage_permissions = "Deny";
        this.acsMarkingConfig.further_sharing = "Deny";
        this.acsMarkingConfig.control_shareability = ["AIS", "CISCP"];

        this.acsMarkingConfig.further_sharing_list = [
          {
            sharing_scope: ["NONFED"],
            rule_effect: "permit",
          },
        ];

        this.acsMarkingConfig.access_privilege_list.forEach((acl) => {
          acl.privilege_action = "ANONYMOUSACCESS";
          acl.rule_effect = "deny";
          delete acl.privilege_scope?.shareability;
        });
        break;
    }

    this.validateAcsMarking();
  }

  private filterDestination(): void {
    let publicOpt = false;
    let publicTlp = "";
    let ciscpOpt = false;
    let ciscpTlp = "";

    this.acsMarkingConfig.destination_list.forEach((dest) => {
      if (dest.startsWith("Public")) {
        publicOpt = true;

        if (dest.endsWith("(TLP:CLEAR)")) publicTlp = "CLEAR";
        else if (dest.endsWith("(TLP:GREEN)")) publicTlp = "GREEN";
        else if (dest.endsWith("(TLP:AMBER)")) publicTlp = "AMBER";
      } else if (dest.startsWith("CISCP")) {
        ciscpOpt = true;

        if (dest.endsWith("(TLP:CLEAR)")) ciscpTlp = "CLEAR";
        else if (dest.endsWith("(TLP:GREEN)")) ciscpTlp = "GREEN";
        else if (dest.endsWith("(TLP:AMBER)")) ciscpTlp = "AMBER";
      }
    });

    if (publicOpt) {
      this.currentDestination[2] = publicOpt;
    } else {
      this.currentDestination[2] = null;
    }

    if (ciscpOpt) {
      this.currentDestination[3] = ciscpOpt;
    } else {
      this.currentDestination[3] = null;
    }

    if (publicOpt || ciscpOpt) {
      this.currentDestination[1] = publicOpt ? publicTlp : ciscpTlp;
    } else {
      this.currentDestination[1] = null;
    }
  }

  protected filterFormalDetermination(): void {
    this.filteredFormalDeterminationOptions = this.formalDeterminationOptions.filter((opt) => {
      if (this.selectedFormalDeterminations.includes(opt)) return false;

      return opt.toLowerCase().includes(this.formalDeterminationText.toLowerCase());
    });
  }

  private prepopulateAcsForm(): void {
    const stored = localStorage.getItem("user-acs");
    let candidate: unknown =
      this.customAcs?.["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"];
    if (!this.custom && stored) {
      try {
        const marking: unknown = JSON.parse(stored);
        candidate = isStixObject(marking)
          ? marking.extensions?.["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"]
          : undefined;
      } catch {
        candidate = undefined;
      }
    }
    this.acsMarkingConfig = structuredClone(this.defaultAcsMarkingConfig);
    if (isJsonObject(candidate) && isJsonObject(candidate["control_set"])) {
      const control = candidate["control_set"];
      const strings = (value: unknown): string[] =>
        Array.isArray(value)
          ? value.filter((item): item is string => typeof item === "string")
          : [];
      if (this.custom)
        this.customFields.nationalities = strings(control["permitted_nationalities"]);
      this.acsMarkingConfig.classification =
        acs_enums.classification.find((value) => value === control["classification"]) ?? "";
      this.selectedFormalDeterminations = strings(control["formal_determination"]);
      this.acsMarkingConfig.control_shareability = strings(control["shareability"]).filter(
        (value): value is "AIS" | "CISCP" => value === "AIS" || value === "CISCP",
      );
      const policy =
        typeof candidate["policy_reference"] === "string" ? candidate["policy_reference"] : "";
      const permission = (key: string) => {
        const value = policy.split(`${key}=`)[1]?.toUpperCase();
        return value?.startsWith("PERMIT") ? "Permit" : value?.startsWith("DENY") ? "Deny" : "";
      };
      this.acsMarkingConfig.usage_permissions = permission("privdefault");
      this.acsMarkingConfig.further_sharing = permission("sharedefault");
      this.acsMarkingConfig.access_privilege_list = readPrivileges(candidate["access_privilege"]);
      this.acsMarkingConfig.further_sharing_list = readFurtherSharing(candidate["further_sharing"]);
    }
    this.determineDestination();
  }

  protected validateAcsMarking(): void {
    let valid = true;

    if (!this.acsMarkingConfig.destination) {
      this.acsErrors.destination = "Destination must be filled";
      valid = false;
    } else {
      this.acsErrors.destination = "";
    }

    if (!this.acsMarkingConfig.classification) {
      this.acsErrors.classification = "Classification must be filled";
      valid = false;
    } else {
      this.acsErrors.classification = "";
    }

    if (this.selectedFormalDeterminations.length === 0) {
      this.acsErrors.formal_determination = "Formal Determination must be selected";
      valid = false;
    } else {
      this.acsErrors.formal_determination = "";
    }

    if (!this.acsMarkingConfig.usage_permissions) {
      this.acsErrors.usage_permission = "Usage Permissions must be selected";
      valid = false;
    } else {
      this.acsErrors.usage_permission = "";
    }

    if (!this.acsMarkingConfig.further_sharing) {
      this.acsErrors.further_sharing = "Further Sharing must be selected";
      valid = false;
    } else {
      this.acsErrors.further_sharing = "";
    }

    switch (this.acsMarkingConfig.destination) {
      case "Federal":
        if (
          this.selectedFormalDeterminations.length === 1 &&
          this.selectedFormalDeterminations.includes("PUBREL")
        )
          if (this.acsMarkingConfig.usage_permissions === "Permit")
            if (this.acsMarkingConfig.further_sharing === "Permit") {
              this.acsErrors.formal_determination =
                "When Destination is only set to Federal, PUBREL/PERMIT/PERMIT is not allowed";
              valid = false;
            }

        break;

      case "Federal, Public (TLP:GREEN)":
      case "Federal, Public (TLP:AMBER)":
        if (this.selectedFormalDeterminations.includes("PUBREL")) {
          this.acsErrors.formal_determination = "Must not include PUBREL";
          valid = false;
        }

        break;
      case "Federal, CISCP (TLP:GREEN)":
      case "Federal, CISCP (TLP:AMBER)":
      case "Federal, Public, CISCP (TLP:GREEN)":
      case "Federal, Public, CISCP (TLP:AMBER)":
        if (this.selectedFormalDeterminations.includes("PUBREL")) {
          this.acsErrors.formal_determination = "Must not include PUBREL";
          valid = false;
        }
        break;
    }

    this.acsIsValid = valid;
  }

  protected expandAccessPrivilege(): void {
    this.showAccessPriv = !this.showAccessPriv;
  }

  protected expandFurtherSharing(): void {
    this.showFurtherSharing = !this.showFurtherSharing;
  }

  protected collapseJson(
    type: "access_privilege_collapse" | "further_sharing_collapse",
    index: number,
  ): void {
    this[type][index] = !this[type][index];
  }

  protected closeStixConfig(data: AcsMarking | null, tlp: string | null): void {
    this.activeModal.close({ acs: data, tlp: tlp });
  }

  protected validateAddObj(): void {
    if (
      !this.acsMarkingConfig.privilege_action ||
      !this.acsMarkingConfig.usage_rule_effect ||
      (this.acsMarkingConfig.entity_list.length === 0 &&
        this.acsMarkingConfig.permitted_nationalities_list.length === 0 &&
        this.acsMarkingConfig.permitted_organizations_list.length === 0 &&
        this.acsMarkingConfig.shareability_list.length === 0)
    ) {
      this.enableObj.access_privilege = false;
    } else {
      this.enableObj.access_privilege = true;
    }

    if (
      this.acsMarkingConfig.sharing_scope_list.length === 0 ||
      !this.acsMarkingConfig.further_rule_effect
    ) {
      this.enableObj.further_sharing = false;
    } else {
      this.enableObj.further_sharing = true;
    }
  }

  protected addObj(prop: "access_privilege_list" | "further_sharing_list"): void {
    if (prop === "access_privilege_list") {
      const privilege_scope: PrivilegeScope = {};

      if (this.acsMarkingConfig.entity_list.length > 0)
        privilege_scope.entity = this.acsMarkingConfig.entity_list;

      if (this.acsMarkingConfig.permitted_nationalities_list.length > 0)
        privilege_scope.permitted_nationalities =
          this.acsMarkingConfig.permitted_nationalities_list;

      if (this.acsMarkingConfig.permitted_organizations_list.length > 0)
        privilege_scope.permitted_organizations =
          this.acsMarkingConfig.permitted_organizations_list;

      if (this.acsMarkingConfig.shareability_list.length > 0)
        privilege_scope.shareability = this.acsMarkingConfig.shareability_list;

      const access_privilege: AccessPrivilege = {
        privilege_action: this.acsMarkingConfig.privilege_action,
        rule_effect: this.acsMarkingConfig.usage_rule_effect.toLowerCase() as "deny" | "permit",
      };

      if (JSON.stringify(privilege_scope) !== "{}")
        access_privilege.privilege_scope = privilege_scope;

      this.acsMarkingConfig.access_privilege_list.push(
        JSON.parse(JSON.stringify(access_privilege)),
      );
      this.access_privilege_collapse.push(false);

      this.acsMarkingConfig.privilege_action = "";
      this.acsMarkingConfig.usage_rule_effect = "";
      this.acsMarkingConfig.entity = "";
      this.acsMarkingConfig.permitted_nationalities = "";
      this.acsMarkingConfig.permitted_organizations = "";
      this.acsMarkingConfig.shareability = "";
      this.acsMarkingConfig.entity_list = [];
      this.acsMarkingConfig.permitted_nationalities_list = [];
      this.acsMarkingConfig.permitted_organizations_list = [];
      this.acsMarkingConfig.shareability_list = [];
      this.enableAddValue.entity_list = false;
      this.enableAddValue.permitted_nationalities_list = false;
      this.enableAddValue.permitted_organizations_list = false;
      this.enableAddValue.shareability_list = false;
      this.enableObj.access_privilege = false;
    } else {
      const further_sharing: FurtherSharing = {
        sharing_scope: this.acsMarkingConfig.sharing_scope_list,
        rule_effect: this.acsMarkingConfig.further_rule_effect.toLowerCase() as "deny" | "permit",
      };

      this.acsMarkingConfig.further_sharing_list.push(JSON.parse(JSON.stringify(further_sharing)));
      this.further_sharing_collapse.push(false);

      this.acsMarkingConfig.sharing_scope = "";
      this.acsMarkingConfig.further_rule_effect = "";
      this.acsMarkingConfig.sharing_scope_list = [];
      this.enableAddValue.sharing_scope_list = false;
      this.enableObj.further_sharing = false;
    }
    this.validateAcsMarking();
  }

  protected removeObj(type: "access_privilege" | "further_sharing", index: number): void {
    this.acsMarkingConfig[`${type}_list`].splice(index, 1);
    this[`${type}_collapse`].splice(index, 1);
    this.validateAcsMarking();
  }

  protected validateAddString(prop: StringListProperty): void {
    const propList = `${prop}_list` as const;

    if (!this.acsMarkingConfig[prop]) {
      this.enableAddValue[propList] = false;
      return;
    }

    if (!(acs_enums[prop] as readonly string[]).includes(this.acsMarkingConfig[prop] as string)) {
      this.enableAddValue[propList] = false;
      return;
    }

    if (this.acsMarkingConfig[propList].length > 0 && this.acsMarkingConfig[prop] === "ALL") {
      this.enableAddValue[propList] = false;
      return;
    }

    if ((this.acsMarkingConfig[propList] as readonly string[]).includes("ALL")) {
      this.enableAddValue[propList] = false;
      return;
    }

    if (
      (this.acsMarkingConfig[propList] as readonly string[]).includes(this.acsMarkingConfig[prop])
    ) {
      this.enableAddValue[propList] = false;
    } else {
      this.enableAddValue[propList] = true;
    }
  }

  protected addFormalDetermination(): void {
    this.selectedFormalDeterminations.push(this.formalDeterminationText);
    this.formalDeterminationText = "";
    this.validateAcsMarking();
    this.filterFormalDetermination();
  }

  protected removeFormalDetermination(index: number): void {
    this.selectedFormalDeterminations.splice(index, 1);
    this.validateAcsMarking();
    this.filterFormalDetermination();
  }

  protected filterOptions(prop: StringListProperty): readonly string[] {
    const text = (this.acsMarkingConfig[prop] ?? "").toLowerCase();
    const added = this.acsMarkingConfig[`${prop}_list`] as readonly string[];
    return (acs_enums[prop] as readonly string[]).filter(
      (opt) => !added.includes(opt) && opt.toLowerCase().includes(text),
    );
  }

  protected addString(prop: StringListProperty): void {
    const propList = `${prop}_list` as const;
    const values: string[] = this.acsMarkingConfig[propList];
    values.push(this.acsMarkingConfig[prop]);
    this.acsMarkingConfig[prop] = "";
    this.enableAddValue[propList] = false;
    this.validateAddObj();
  }

  protected removeString(prop: StringListProperty, value: string): void {
    const values: string[] = this.acsMarkingConfig[`${prop}_list`];
    const index = values.indexOf(value);
    if (index !== -1) values.splice(index, 1);
    this.validateAddString(prop);
    this.validateAddObj();
  }

  protected generateAcs(): void {
    const storedIdentity = localStorage.getItem("identity");

    const acs: AcsMarking = {
      type: "marking-definition",
      spec_version: "2.1",
      id: `marking-definition--${uuid()}`,
      created: new Date().toISOString(),
      created_by_ref: storedIdentity
        ? storedIdentity
        : this.envService.getConfigObj("default_identity", "id"),
      extensions: {
        "extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce": {
          extension_type: "property-extension",
          identifier: "isa:guide.19001.DFTA-a9bdb603-7f4f-44c6-acb0-d47f614e64b2",
          create_date_time: new Date().toISOString(),
          responsible_entity_custodian: "USA.DHS.CISA.CSD.TH",
          responsible_entity_originator: "USA.DHS.CISA.CSD.TH",
          policy_reference: `urn:isa:policy:acs:ns:v3.0?privdefault=${this.acsMarkingConfig.usage_permissions.toLowerCase()}&sharedefault=${this.acsMarkingConfig.further_sharing.toLowerCase()}`,
          control_set: {
            classification: this.acsMarkingConfig.classification,
          },
          authority_reference: ["urn:isa:authority:ais"],
        },
      },
    };

    if (this.custom) {
      const extension =
        this.customAcs["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"];

      const identifier = extension.identifier;
      const customDate = extension.create_date_time;
      const custodian = extension.responsible_entity_custodian;
      const originator = extension.responsible_entity_originator;

      if (identifier)
        acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"].identifier =
          identifier;
      else
        delete acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"]
          .identifier;

      if (custodian)
        acs.extensions[
          "extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"
        ].responsible_entity_custodian = custodian;
      else
        delete acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"]
          .responsible_entity_custodian;

      if (originator)
        acs.extensions[
          "extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"
        ].responsible_entity_originator = originator;
      else
        delete acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"]
          .responsible_entity_originator;

      if (customDate)
        acs.extensions[
          "extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"
        ].create_date_time = customDate;
      else
        delete acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"]
          .create_date_time;

      if (this.customFields.nationalities.length > 0) {
        acs.extensions[
          "extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"
        ].control_set.permitted_nationalities = this.customFields.nationalities;
      }

      delete acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"]
        .authority_reference;
    }

    acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"].control_set[
      "formal_determination"
    ] = [...this.selectedFormalDeterminations];

    acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"].control_set[
      "shareability"
    ] = [...this.acsMarkingConfig.control_shareability];

    if (
      acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"].control_set[
        "shareability"
      ].length === 0
    )
      delete acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"]
        .control_set["shareability"];

    if (this.acsMarkingConfig.access_privilege_list.length > 0) {
      acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"][
        "access_privilege"
      ] = this.acsMarkingConfig.access_privilege_list;
    }

    if (this.acsMarkingConfig.further_sharing_list.length > 0) {
      acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"][
        "further_sharing"
      ] = this.acsMarkingConfig.further_sharing_list;
    }

    this.applyAcs(acs);
  }

  private filterTlp(o: StixObject): StixObject {
    if (!o.object_marking_refs) return o;

    const tlp1 = this.stixService.getTlpOptions("v1").map((tlp) => tlp.value);
    const tlp2 = this.stixService.getTlpOptions("v2").map((tlp) => tlp.value);

    o.object_marking_refs = o.object_marking_refs.filter((id: string) => {
      if (tlp1.includes(id) || tlp2.includes(id)) return false;

      return true;
    });

    return o;
  }

  private filterTlpFromReport(o: StixObject): void {
    if (!o.object_refs) o.object_refs = [];

    const tlp1 = this.stixService.getTlpOptions("v1").map((tlp) => tlp.value);
    const tlp2 = this.stixService.getTlpOptions("v2").map((tlp) => tlp.value);

    o.object_refs = o.object_refs.filter(
      (ref: string) => !tlp1.includes(ref) && !tlp2.includes(ref),
    );
  }

  private async applyAcs(acs: AcsMarking): Promise<void> {
    try {
      let tlp = "";

      if (!this.custom) {
        this.isLoading = true;

        if (acs) {
          acs.extensions["extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce"][
            "responsible_entity_custodian"
          ] = "USA.DHS.NCCIC";

          let selected_acs_id = acs.id;

          if (!this.custom) {
            const storedAcs = localStorage.getItem("user-acs");

            //Find previously added ACS from the modal
            if (storedAcs) {
              const userDefinedAcs: unknown = JSON.parse(storedAcs);

              if (isStixObject(userDefinedAcs))
                await this.stixService.removeComponent(userDefinedAcs.id);
            }
          }

          await this.stixService.addComponent(acs);

          if (!this.custom) {
            let newBundle = await this.stixService.db.imxCache.orderBy("index").toArray();

            const storedVersions = localStorage.getItem("new_version_objects");
            const newVersion: unknown = storedVersions ? JSON.parse(storedVersions) : [];

            newBundle.forEach((obj) => {
              let o = obj.object;

              const storedIdentity = localStorage.getItem("identity");

              if (
                o.type !== "marking-definition" &&
                o.id !== this.envService.getConfigObj("default_identity", "id") &&
                (o.created_by_ref == this.envService.getConfigObj("default_identity", "id") ||
                  (storedIdentity && o.created_by_ref == storedIdentity) ||
                  !o.created_by_ref)
              ) {
                if (!o.object_marking_refs) {
                  o.object_marking_refs = [];
                } else {
                  o.object_marking_refs = o.object_marking_refs.filter(
                    (marking_ref: string | number) => !this.stixService.acsMarkings[marking_ref],
                  );
                }

                o.object_marking_refs.push(selected_acs_id);

                if (Array.isArray(newVersion) && newVersion.includes(o.id))
                  o.modified = new Date().toISOString();

                //Apply TLP appropriately

                switch (this.acsMarkingConfig.destination) {
                  case "Federal":
                    tlp = "";
                    break;
                  case "Federal, CISCP (TLP:AMBER)":
                  case "Federal, Public (TLP:AMBER)":
                  case "Federal, Public, CISCP (TLP:AMBER)":
                    tlp = "TLP:AMBER";
                    break;
                  case "Federal, CISCP (TLP:GREEN)":
                  case "Federal, Public (TLP:GREEN)":
                  case "Federal, Public, CISCP (TLP:GREEN)":
                    tlp = "TLP:GREEN";
                    break;
                  case "Federal, Public (TLP:CLEAR)":
                    tlp = "TLP:CLEAR";
                    break;
                }

                if (tlp) {
                  let tlpId = TLP20_OPTIONS.find((elem) => elem.name === tlp);
                  localStorage.getItem("identity");

                  this.filterTlp(o);

                  if (!o.object_marking_refs) o.object_marking_refs = [];

                  if (tlpId) o.object_marking_refs.push(tlpId.id);

                  if (o.type === "report") {
                    this.filterTlpFromReport(o);
                    if (tlpId) o.object_refs?.push(tlpId.id);
                  }
                }
              }
            });

            await this.stixService.db.imxCache.bulkPut(newBundle);
            //Update the in-memory bundle now so the bundle view shows the marking once the modal closes
            const objects = newBundle.map((obj) => obj.object);
            this.stixService.bundle.objects = objects.filter((obj) =>
              STIX_OBJECTS_LIST.includes(obj.type),
            );
            this.stixService.customObjects = objects.filter(
              (obj) => !STIX_OBJECTS_LIST.includes(obj.type),
            );
            const acs_type = localStorage.getItem("acs-type");
            let acs_types: Record<string, string>;

            if (!acs_type) acs_types = {};
            else acs_types = JSON.parse(acs_type);

            acs_types[acs.id] = this.acsMarkingConfig.destination;

            localStorage.setItem("acs-type", JSON.stringify(acs_types));
            localStorage.setItem("user-acs", JSON.stringify(acs));
          }
        }
      }
      this.isResetNeeded = false;
      this.closeStixConfig(acs, tlp);
    } catch (e) {
      console.error(e);
      this.isResetNeeded = false;
      this.closeStixConfig(null, null);
    } finally {
      this.isLoading = false;
    }
  }

  private formalDeterminationView(formalDet: string): string {
    if (formalDet === "Federal and non-Federal Entities") return "Federal and CISCP";

    return formalDet;
  }

  private determineDestination(): void {
    const acsObj = {
      policy_reference: "",
      control_set: {
        formal_determination: this.selectedFormalDeterminations,
        shareability: this.acsMarkingConfig.control_shareability,
      },
      access_privilege: this.acsMarkingConfig.access_privilege_list,
      further_sharing: this.acsMarkingConfig.further_sharing_list,
    };

    this.acsMarkingConfig.destination = this.stixService.determineAcs(
      acsObj,
      this.acsMarkingConfig.usage_permissions,
      this.acsMarkingConfig.further_sharing,
    );

    if (!this.custom) {
      this.updateDestination();
    } else {
      this.validateAcsMarking();
    }
  }
}
