import { isJsonObject, type JsonValue } from "./domain";

/** A STIX object being edited. Optional fields depend on the object's type. */
export interface StixObject {
  [property: string]: unknown;
  type: string;
  id: string;
  spec_version?: string;
  name?: string;
  description?: string;
  value?: string;
  url?: string;
  payload_bin?: string;
  path?: string;
  from_ref?: string;
  subject?: string;
  src_ref?: string;
  dst_ref?: string;
  command_line?: string;
  cpe?: string;
  account_type?: string;
  user_id?: string;
  account_login?: string;
  key?: string;
  serial_number?: string;
  sighting_of_ref?: string;
  country?: string;
  city?: string;
  number?: number;
  pid?: number;
  cwd?: string;
  display_name?: string;
  issuer?: string;
  first_observed?: string;
  contents?:
    | Record<string, import("./domain").JsonObject>
    | { lang: string; fields: import("./domain").JsonObject; fieldName?: string }[];
  created?: string;
  modified?: string;
  created_by_ref?: string;
  object_marking_refs?: string[];
  object_refs?: string[];
  external_references?: StixExternalReference[];
  granular_markings?: { marking_ref: string; selectors: string[]; lang?: string }[];
  extensions?: Record<string, Record<string, JsonValue>>;
  hashes?: Record<string, string>;
  labels?: string[];
  source_ref?: string;
  target_ref?: string;
  relationship_type?: string;
  revoked?: boolean;
  confidence?: number;
  definition_type?: string;
  extension_types?: string[];
  definition?: Record<string, JsonValue>;
}

export interface StixExternalReference {
  source_name: string;
  description?: string;
  url?: string;
  external_id?: string;
  hashes?: Record<string, string>;
}

export interface TlpOption {
  key: string;
  value?: string;
  name: string;
  css: string;
  description?: string;
  short: string;
}

export interface AcsExtension {
  policy_reference: string;
  control_set: { formal_determination: string[]; shareability: string[] };
  further_sharing: { rule_effect: string; sharing_scope: string[] }[];
}

export function readAcsExtension(value: unknown): AcsExtension | null {
  if (!isJsonObject(value) || typeof value["policy_reference"] !== "string") return null;
  const strings = (input: unknown): string[] =>
    Array.isArray(input) ? input.filter((item): item is string => typeof item === "string") : [];
  const control = isJsonObject(value["control_set"]) ? value["control_set"] : {};
  const sharing = value["further_sharing"];
  return {
    policy_reference: value["policy_reference"],
    control_set: {
      formal_determination: strings(control["formal_determination"]),
      shareability: strings(control["shareability"]),
    },
    further_sharing: Array.isArray(sharing)
      ? sharing.filter(isJsonObject).map((entry) => ({
          rule_effect: typeof entry["rule_effect"] === "string" ? entry["rule_effect"] : "",
          sharing_scope: strings(entry["sharing_scope"]),
        }))
      : [],
  };
}

export function isStixObject(value: unknown): value is StixObject {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "type" in value &&
    typeof value.type === "string"
  );
}
