import type { GuidedObjectDraft } from "./guided";
import type { StixObject } from "./stix";
import type { JsonObject } from "./domain";

export interface GuidedViewDraft
  extends
    GuidedObjectDraft,
    Pick<
      StixObject,
      | "value"
      | "url"
      | "payload_bin"
      | "path"
      | "subject"
      | "hashes"
      | "number"
      | "pid"
      | "cwd"
      | "user_id"
      | "account_login"
      | "key"
      | "serial_number"
      | "issuer"
      | "src_ref"
      | "dst_ref"
    > {
  type: string;
  impact_category?: string;
}

export interface GuidedAttackDraft extends GuidedViewDraft {
  name: string;
  kill_chain_phases: { kill_chain_name: string; phase_name: string }[];
  external_references: { source_name: string; external_id?: string; url?: string }[];
  sco_ttp?: string[];
  ind_ttp?: string[];
}

export interface GuidedObservedDraft extends GuidedViewDraft {
  first_observed?: Date | string;
  last_observed?: Date | string;
  firstObservedTimeZone?: string;
  lastObservedTimeZone?: string;
  first_seen?: Date | string;
  last_seen?: Date | string;
  object_refs?: string[];
  number_observed?: number;
  count?: number;
}

export interface GuidedPatternDraft extends GuidedViewDraft {
  pattern?: string;
  pattern_type?: string;
  main?: GuidedPatternDraft;
  observed?: GuidedObservedDraft;
}

export interface GuidedImpactDraft extends GuidedViewDraft {
  impact_category: string;
  recoverability?: string;
  impacted_refs?: string[];
  extensions?: Record<string, JsonObject>;
}

export interface GuidedIdentityDraft extends GuidedViewDraft {
  arr?: GuidedIdentityDraft[];
  sectors?: string[];
  identity_class?: string;
  contact_information?: string | null;
  roles?: string[];
  primary_motivation?: string;
  extensions?: Record<string, Record<string, unknown>>;
}
