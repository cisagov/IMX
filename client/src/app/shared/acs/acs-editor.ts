import { v4 as uuid } from "uuid";
import {
  acs_enums,
  type AccessPrivilege,
  type AcsConfig,
  type Destination,
  type FurtherSharing,
  type PrivilegeScope,
} from "@app/dialogs/analyst1-dialog/acs-types";
import { isJsonObject, type JsonObject } from "@app/types/domain";
import type { StixObject } from "@app/types/stix";
import { determineAcsDestination } from "./acs-destination";

export const ACS_EXTENSION_ID = "extension-definition--3a65884d-005a-4290-8335-cb2d778a83ce";

export type AcsEditorConfig = Required<Omit<AcsConfig, "destination_list">>;
export type AcsStringListProperty =
  | "entity"
  | "permitted_nationalities"
  | "permitted_organizations"
  | "shareability"
  | "sharing_scope";
export type AcsDetails = JsonObject & {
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
export type AcsMarking = StixObject & { extensions: Record<string, AcsDetails> };

const CYBER_THREAT = "INFORMATION-DIRECTLY-RELATED-TO-CYBERSECURITY-THREAT";
const PUBLICLY_RELEASABLE = "PUBREL";
const FORMAL_DETERMINATION_OPTIONS = [CYBER_THREAT, "FOUO", "AIS", PUBLICLY_RELEASABLE];

/**
 * The points on which the dialogs that edit ACS markings deliberately differ. Everything else
 * about the form is the same for all of them.
 */
export interface AcsEditorRules {
  /** Choosing Federal also denies the access privileges it restricts, instead of leaving their effect. */
  federalDeniesAccess: boolean;
  /** PUBREL is checked against the destination: not allowed where the marking is not publicly releasable. */
  checksPubrelAgainstDestination: boolean;
  /** The order AIS and CISCP are written in when a destination shares with both. */
  shareabilityOrder: readonly ("AIS" | "CISCP")[];
  /** A reset leaves the formal determinations and the expanded rules as they are. */
  resetKeepsFormalDeterminations: boolean;
}

/** The bundle editor's ACS dialog. */
export const BUNDLE_ACS_RULES: AcsEditorRules = {
  federalDeniesAccess: true,
  checksPubrelAgainstDestination: true,
  shareabilityOrder: ["AIS", "CISCP"],
  resetKeepsFormalDeterminations: false,
};

/** The Analyst1 dialog, which is deliberately more lenient than the bundle editor. */
export const ANALYST1_ACS_RULES: AcsEditorRules = {
  federalDeniesAccess: false,
  checksPubrelAgainstDestination: false,
  shareabilityOrder: ["CISCP", "AIS"],
  resetKeepsFormalDeterminations: true,
};

interface DestinationPreset {
  publiclyReleasable: boolean;
  usage: "Deny" | "Permit";
  furtherSharing: "Deny" | "Permit";
  shareability: ("AIS" | "CISCP")[];
}

/** What choosing a destination beyond Federal sets on the marking. */
const DESTINATION_PRESETS: Record<Exclude<Destination, "" | "Federal">, DestinationPreset> = {
  "Federal, Public (TLP:CLEAR)": {
    publiclyReleasable: true,
    usage: "Permit",
    furtherSharing: "Permit",
    shareability: [],
  },
  "Federal, Public (TLP:GREEN)": {
    publiclyReleasable: false,
    usage: "Deny",
    furtherSharing: "Permit",
    shareability: ["AIS"],
  },
  "Federal, Public (TLP:AMBER)": {
    publiclyReleasable: false,
    usage: "Deny",
    furtherSharing: "Deny",
    shareability: ["AIS"],
  },
  "Federal, CISCP (TLP:GREEN)": {
    publiclyReleasable: false,
    usage: "Deny",
    furtherSharing: "Permit",
    shareability: ["CISCP"],
  },
  "Federal, CISCP (TLP:AMBER)": {
    publiclyReleasable: false,
    usage: "Deny",
    furtherSharing: "Deny",
    shareability: ["CISCP"],
  },
  "Federal, Public, CISCP (TLP:GREEN)": {
    publiclyReleasable: false,
    usage: "Deny",
    furtherSharing: "Permit",
    shareability: ["AIS", "CISCP"],
  },
  "Federal, Public, CISCP (TLP:AMBER)": {
    publiclyReleasable: false,
    usage: "Deny",
    furtherSharing: "Deny",
    shareability: ["AIS", "CISCP"],
  },
};

function defaultConfig(): AcsEditorConfig {
  return {
    destination: "",
    classification: "U",
    formal_determination: "",
    control_shareability: [],
    usage_permissions: "Deny",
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
    further_sharing_list: [{ sharing_scope: ["USA.USG"], rule_effect: "permit" }],
  };
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function enumValues<T extends string>(value: unknown, allowed: readonly T[]): T[] {
  return strings(value).filter((item): item is T => (allowed as readonly string[]).includes(item));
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

/** Read "Permit" or "Deny" for one default (e.g. "privdefault") out of a policy reference. */
function policyDefault(policy: string, key: string): "Deny" | "Permit" | "" {
  const value = policy.split(`${key}=`)[1]?.toUpperCase();
  if (value?.startsWith("PERMIT")) return "Permit";
  return value?.startsWith("DENY") ? "Deny" : "";
}

/**
 * The state and rules behind an ACS marking form. Each dialog that edits an ACS marking holds its
 * own instance and binds its template to it.
 */
export class AcsEditor {
  public config = defaultConfig();
  public readonly errors = {
    destination: "Destination must be filled",
    classification: "Classification must be filled",
    formal_determination: "Formal Determination must be selected",
    usage_permission: "",
    further_sharing: "",
  };
  public isValid = false;

  public readonly enableAddValue = {
    entity_list: false,
    permitted_nationalities_list: false,
    permitted_organizations_list: false,
    shareability_list: false,
    sharing_scope_list: false,
  };
  public readonly enableObj = { access_privilege: false, further_sharing: false };

  public readonly access_privilege_collapse: boolean[] = [];
  public readonly further_sharing_collapse: boolean[] = [];

  public selectedFormalDeterminations: string[] = [CYBER_THREAT];
  public formalDeterminationText = "";
  public filteredFormalDeterminationOptions: string[] = [];

  /** Sections a destination can hide; no destination hides any of them yet. */
  public readonly destinationDisabledProp = {
    shareability: false,
    furtherSharing: false,
    furtherSharingOption: false,
    accessPrivilege: false,
    accessPrivilegeOption: false,
    formalDetermination: false,
  };

  constructor(private readonly rules: AcsEditorRules = BUNDLE_ACS_RULES) {}

  /** Put the form back to a new marking's defaults. */
  public reset(): void {
    this.config = defaultConfig();
    if (!this.rules.resetKeepsFormalDeterminations) {
      this.selectedFormalDeterminations = [CYBER_THREAT];
      this.formalDeterminationText = "";
      this.access_privilege_collapse.length = 0;
      this.further_sharing_collapse.length = 0;
    }
    Object.assign(this.errors, {
      destination: "Destination must be filled",
      classification: "Classification must be filled",
      formal_determination: "Formal Determination must be selected",
      usage_permission: "",
      further_sharing: "",
    });
    this.isValid = false;
    for (const key of Object.keys(this.enableAddValue) as (keyof AcsEditor["enableAddValue"])[])
      this.enableAddValue[key] = false;
    this.enableObj.access_privilege = false;
    this.enableObj.further_sharing = false;
  }

  /** Fill the form from an existing ACS extension; anything unusable leaves the defaults. */
  public load(extension: unknown): void {
    this.reset();
    if (!isJsonObject(extension) || !isJsonObject(extension["control_set"])) return;

    const control = extension["control_set"];
    const policy =
      typeof extension["policy_reference"] === "string" ? extension["policy_reference"] : "";
    this.config.classification =
      acs_enums.classification.find((value) => value === control["classification"]) ?? "";
    this.selectedFormalDeterminations = strings(control["formal_determination"]);
    this.config.control_shareability = enumValues(control["shareability"], ["AIS", "CISCP"]);
    this.config.usage_permissions = policyDefault(policy, "privdefault");
    this.config.further_sharing = policyDefault(policy, "sharedefault");
    this.config.access_privilege_list = readPrivileges(extension["access_privilege"]);
    this.config.further_sharing_list = readFurtherSharing(extension["further_sharing"]);
  }

  /**
   * Work out the destination the current form describes.
   * @param applyPreset also align the form with that destination, as choosing it would
   */
  public determineDestination(applyPreset = true): void {
    this.config.destination = determineAcsDestination(
      {
        policy_reference: "",
        control_set: {
          formal_determination: this.selectedFormalDeterminations,
          shareability: this.config.control_shareability,
        },
        further_sharing: this.config.further_sharing_list,
      },
      this.config.usage_permissions,
      this.config.further_sharing,
    );

    if (applyPreset) this.updateDestination();
    else this.validate();
  }

  /** Align the rest of the form with the chosen destination. */
  public updateDestination(): void {
    const { config } = this;
    if (config.destination === "") return;

    if (config.destination === "Federal") {
      config.control_shareability = [];
      // Deny/Deny is forced only while there is an access privilege to restrict.
      if (config.access_privilege_list.length > 0) {
        config.usage_permissions = "Deny";
        config.further_sharing = "Deny";
      }
      this.restrictToAnonymousAccess(this.rules.federalDeniesAccess ? "deny" : undefined);
    } else {
      const preset = DESTINATION_PRESETS[config.destination];
      if (preset.publiclyReleasable) {
        this.selectedFormalDeterminations = [CYBER_THREAT, PUBLICLY_RELEASABLE];
      } else {
        this.selectedFormalDeterminations = this.selectedFormalDeterminations.filter(
          (determination) => determination !== PUBLICLY_RELEASABLE,
        );
        if (this.selectedFormalDeterminations.length === 0)
          this.selectedFormalDeterminations.push(CYBER_THREAT);
      }
      config.usage_permissions = preset.usage;
      config.further_sharing = preset.furtherSharing;
      config.control_shareability = this.rules.shareabilityOrder.filter((value) =>
        preset.shareability.includes(value),
      );
      config.further_sharing_list =
        preset.furtherSharing === "Deny"
          ? [{ sharing_scope: ["NONFED"], rule_effect: "permit" }]
          : [];
      this.restrictToAnonymousAccess(preset.usage === "Permit" ? "permit" : "deny");
    }

    this.validate();
  }

  /** @param effect the effect every access privilege takes; left as it is when omitted */
  private restrictToAnonymousAccess(effect?: "deny" | "permit"): void {
    for (const privilege of this.config.access_privilege_list) {
      privilege.privilege_action = "ANONYMOUSACCESS";
      if (effect) privilege.rule_effect = effect;
      delete privilege.privilege_scope?.shareability;
    }
  }

  public validate(): void {
    const { config, errors } = this;
    const determinations = this.selectedFormalDeterminations;

    errors.destination = config.destination ? "" : "Destination must be filled";
    errors.classification = config.classification ? "" : "Classification must be filled";
    errors.formal_determination =
      determinations.length > 0 ? "" : "Formal Determination must be selected";
    errors.usage_permission = config.usage_permissions ? "" : "Usage Permissions must be selected";
    errors.further_sharing = config.further_sharing ? "" : "Further Sharing must be selected";

    if (this.rules.checksPubrelAgainstDestination && determinations.includes(PUBLICLY_RELEASABLE)) {
      if (config.destination === "Federal") {
        if (
          determinations.length === 1 &&
          config.usage_permissions === "Permit" &&
          config.further_sharing === "Permit"
        )
          errors.formal_determination =
            "When Destination is only set to Federal, PUBREL/PERMIT/PERMIT is not allowed";
      } else if (
        config.destination !== "" &&
        !DESTINATION_PRESETS[config.destination].publiclyReleasable
      ) {
        errors.formal_determination = "Must not include PUBREL";
      }
    }

    this.isValid = Object.values(errors).every((message) => !message);
  }

  public filterFormalDetermination(): void {
    const text = this.formalDeterminationText.toLowerCase();
    this.filteredFormalDeterminationOptions = FORMAL_DETERMINATION_OPTIONS.filter(
      (option) =>
        !this.selectedFormalDeterminations.includes(option) && option.toLowerCase().includes(text),
    );
  }

  public addFormalDetermination(): void {
    this.selectedFormalDeterminations.push(this.formalDeterminationText);
    this.formalDeterminationText = "";
    this.validate();
    this.filterFormalDetermination();
  }

  public removeFormalDetermination(index: number): void {
    this.selectedFormalDeterminations.splice(index, 1);
    this.validate();
    this.filterFormalDetermination();
  }

  /** The values of a list property that match what is typed and are not added yet. */
  public filterOptions(prop: AcsStringListProperty): readonly string[] {
    const text = (this.config[prop] ?? "").toLowerCase();
    const added = this.config[`${prop}_list`] as readonly string[];
    return (acs_enums[prop] as readonly string[]).filter(
      (option) => !added.includes(option) && option.toLowerCase().includes(text),
    );
  }

  /** Allow adding the typed value only if it is a known value that fits alongside those added. */
  public validateAddString(prop: AcsStringListProperty): void {
    const value: string = this.config[prop];
    const added = this.config[`${prop}_list`] as readonly string[];
    this.enableAddValue[`${prop}_list`] =
      value !== "" &&
      (acs_enums[prop] as readonly string[]).includes(value) &&
      !(value === "ALL" && added.length > 0) &&
      !added.includes("ALL") &&
      !added.includes(value);
  }

  public addString(prop: AcsStringListProperty): void {
    const propList = `${prop}_list` as const;
    const values: string[] = this.config[propList];
    values.push(this.config[prop]);
    this.config[prop] = "";
    this.enableAddValue[propList] = false;
    this.validateAddObj();
  }

  public removeString(prop: AcsStringListProperty, value: string): void {
    const values: string[] = this.config[`${prop}_list`];
    const index = values.indexOf(value);
    if (index !== -1) values.splice(index, 1);
    this.validateAddString(prop);
    this.validateAddObj();
  }

  /** Allow adding an access privilege or further sharing rule once its inputs are complete. */
  public validateAddObj(): void {
    const { config } = this;
    const hasScope =
      config.entity_list.length > 0 ||
      config.permitted_nationalities_list.length > 0 ||
      config.permitted_organizations_list.length > 0 ||
      config.shareability_list.length > 0;
    this.enableObj.access_privilege =
      !!config.privilege_action && !!config.usage_rule_effect && hasScope;
    this.enableObj.further_sharing =
      config.sharing_scope_list.length > 0 && !!config.further_rule_effect;
  }

  public addObj(prop: "access_privilege_list" | "further_sharing_list"): void {
    const { config } = this;
    if (prop === "access_privilege_list") {
      const scope: PrivilegeScope = {};
      if (config.entity_list.length > 0) scope.entity = config.entity_list;
      if (config.permitted_nationalities_list.length > 0)
        scope.permitted_nationalities = config.permitted_nationalities_list;
      if (config.permitted_organizations_list.length > 0)
        scope.permitted_organizations = config.permitted_organizations_list;
      if (config.shareability_list.length > 0) scope.shareability = config.shareability_list;

      const privilege: AccessPrivilege = {
        privilege_action: config.privilege_action,
        rule_effect: config.usage_rule_effect.toLowerCase() as "deny" | "permit",
      };
      if (Object.keys(scope).length > 0) privilege.privilege_scope = scope;

      config.access_privilege_list.push(structuredClone(privilege));
      this.access_privilege_collapse.push(false);

      config.privilege_action = "";
      config.usage_rule_effect = "";
      config.entity = "";
      config.permitted_nationalities = "";
      config.permitted_organizations = "";
      config.shareability = "";
      config.entity_list = [];
      config.permitted_nationalities_list = [];
      config.permitted_organizations_list = [];
      config.shareability_list = [];
      this.enableAddValue.entity_list = false;
      this.enableAddValue.permitted_nationalities_list = false;
      this.enableAddValue.permitted_organizations_list = false;
      this.enableAddValue.shareability_list = false;
      this.enableObj.access_privilege = false;
    } else {
      config.further_sharing_list.push({
        sharing_scope: [...config.sharing_scope_list],
        rule_effect: config.further_rule_effect.toLowerCase() as "deny" | "permit",
      });
      this.further_sharing_collapse.push(false);

      config.sharing_scope = "";
      config.further_rule_effect = "";
      config.sharing_scope_list = [];
      this.enableAddValue.sharing_scope_list = false;
      this.enableObj.further_sharing = false;
    }
    this.validate();
  }

  public removeObj(type: "access_privilege" | "further_sharing", index: number): void {
    this.config[`${type}_list`].splice(index, 1);
    this[`${type}_collapse`].splice(index, 1);
    this.validate();
  }

  public collapseJson(
    type: "access_privilege_collapse" | "further_sharing_collapse",
    index: number,
  ): void {
    this[type][index] = !this[type][index];
  }

  /**
   * Build the marking definition the form describes.
   * @param createdByRef the identity creating the marking
   * @param extraControlSet control-set properties the form does not edit but should carry over
   */
  public buildMarking(createdByRef: string, extraControlSet: JsonObject = {}): AcsMarking {
    const { config } = this;
    const now = new Date().toISOString();
    const details: AcsDetails = {
      extension_type: "property-extension",
      identifier: "isa:guide.19001.DFTA-a9bdb603-7f4f-44c6-acb0-d47f614e64b2",
      create_date_time: now,
      responsible_entity_custodian: "USA.DHS.CISA.CSD.TH",
      responsible_entity_originator: "USA.DHS.CISA.CSD.TH",
      policy_reference: `urn:isa:policy:acs:ns:v3.0?privdefault=${config.usage_permissions.toLowerCase()}&sharedefault=${config.further_sharing.toLowerCase()}`,
      control_set: {
        classification: config.classification,
        ...extraControlSet,
        formal_determination: [...this.selectedFormalDeterminations],
      },
      authority_reference: ["urn:isa:authority:ais"],
    };

    if (config.control_shareability.length > 0)
      details.control_set.shareability = [...config.control_shareability];
    if (config.access_privilege_list.length > 0)
      details.access_privilege = structuredClone(config.access_privilege_list);
    if (config.further_sharing_list.length > 0)
      details.further_sharing = structuredClone(config.further_sharing_list);

    return {
      type: "marking-definition",
      spec_version: "2.1",
      id: `marking-definition--${uuid()}`,
      created: now,
      created_by_ref: createdByRef,
      extensions: { [ACS_EXTENSION_ID]: details },
    };
  }
}
