import type { ExternalReference } from "../models/external-reference";
import type { GranularMarking } from "../models/granular-marking";
import type { ChangedObject } from "../incident-core-extension/changed-object/changed-object";
import type { SnippetObject } from "../malware-behaviour-extension/snippet/snippet";
import type { DetectionRuleObject } from "../malware-behaviour-extension/detection-rule/detection-rule";
import type { JsonObject } from "./domain";

/** Partially completed form state; extension keys must be narrowed before use. */
export interface ObjectDraft extends Record<string, unknown> {
  type?: string;
  id?: string;
  name?: string;
  description?: string;
  spec_version?: string;
  created?: string;
  modified?: string;
  created_by_ref?: string;
  confidence?: number;
  labels?: string[];
  object_marking_refs?: string[];
  external_references?: ExternalReference[];
  granular_markings?: GranularMarking[];
  extensions?: Record<string, JsonObject>;
  lang?: string;
  revoked?: boolean | string;
}

export interface IncidentObjectDraft extends ObjectDraft {
  changed_objects?: ChangedObject[];
  event_types?: string[];
  impacted_refs?: string[];
  sighting_refs?: string[];
  task_types?: string[];
  criticality?: number;
  start_time?: string | Date;
  end_time?: string | Date;
  impact_category?: string;
  impacted_entity_counts?: Record<string, number>;
  next_event_refs?: string[];
  next_task_refs?: string[];
  outcome?: string;
  priority?: number;
  status?: string;
  superseded_by_ref?: string;
}

export interface IncidentExtensionDraft extends Record<string, unknown> {
  isEnabled?: boolean;
  extension_type?: string;
  criticality?: number;
  determination?: string;
  investigation_status?: string;
  event_refs?: string[];
  impact_refs?: string[];
  task_refs?: string[];
  impacted_entity_counts?: Record<string, number>;
  detection_methods?: string[];
  incident_types?: string[];
  scores?: { name: string; value: string; description?: string }[];
}

export interface MalwareObjectDraft extends ObjectDraft {
  behavior_ref?: string;
  contributor_refs?: string[];
  related_object_refs?: string[];
  objective_refs?: string[];
  detection_rules?: DetectionRuleObject[];
  snippets?: SnippetObject[];
  obj_defn?: ExternalReference;
  object_defn?: string;
  tags?: Record<string, string>;
}

export interface MalwareCorpusDraft extends Record<string, unknown> {
  extension_type?: string;
  isEnabled?: boolean;
  obj_defn?: ExternalReference;
  year?: number;
  platforms?: string[];
}

export type IncidentArrayKey =
  | "impact_refs"
  | "task_refs"
  | "event_refs"
  | "detection_methods"
  | "incident_types";

/** Inputs for the shared custom-property editor. Collections stay typed until serialization. */
export class CustomPropertyForm {
  type = "";
  name = "";
  text = "";
  boolean = "";
  integer = "";
  datetime: string | Date = "";
  value = "";
  key = "";
  isEditing = false;
  customArray: string[] = [];
  customDict = new Map<string, string>();
}

export function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

/** A custom STIX form can receive booleans as select strings before normalization. */
export interface CustomObjectDraft extends ObjectDraft {
  id: string;
  type: string;
  extensions: Record<string, JsonObject>;
  revoked?: boolean | string;
  defanged?: boolean | string;
  modal_labels?: string[];
  body?: string;
  body_raw_ref?: string;
  value?: string;
  description?: string;
  contact_number?: string;
  email_address_ref?: string;
  user_account_ref?: string;
}

export function createCustomObjectDraft(): CustomObjectDraft {
  return { id: "", type: "", extensions: {} };
}

export interface FormSnapshot {
  iceObject?: string;
  objMarkRef?: string;
  granularMarking?: string;
  externalRef?: string;
  labels?: string;
  extensions?: string;
  tags?: string;
  impactCategoryFormData?: string;
}

export type IncidentObjectArrayKey =
  | "event_types"
  | "impacted_refs"
  | "sighting_refs"
  | "next_event_refs"
  | "next_task_refs"
  | "task_types";
export type MalwareObjectArrayKey = "contributor_refs" | "related_object_refs" | "objective_refs";
export interface ImpactField {
  type: string;
  label: string;
  model: string;
  stixKey: string;
  options?: { label: string; value?: string }[];
  required?: boolean;
}
