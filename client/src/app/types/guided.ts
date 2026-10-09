import type { STIX_OBJECTS } from "../models/stix-objects";

export type StixObjectOption = (typeof STIX_OBJECTS)[number]["objects"][number];

/** Draft fields are open because users can author custom STIX extensions. */
export interface GuidedObjectDraft {
  [property: string]: unknown;
  type?: string;
  id?: string;
  name?: string;
  description?: string | null;
  cartId?: number | null;
  linkId?: number;
  display_name?: string;
  alignment?: string;
}

export interface GuidedEventDraft extends GuidedObjectDraft {
  type: string;
  name: string;
  goal?: string;
}

export interface GuidedWhenEventDraft extends GuidedObjectDraft {
  type: string;
  status: string;
  event?: GuidedEventDraft;
  timeZone?: string;
  startTime?: Date | null;
  endTime?: Date | null;
}

export interface GuidedThreatActorDraft extends GuidedObjectDraft {
  type: string;
  name: string;
  roles?: string[];
  primary_motivation?: string;
}

export interface GuidedVulnerabilityDraft extends GuidedObjectDraft {
  type: string;
  name: string;
  ttp?: string;
  external_references?: { source_name: string; url?: string; external_id?: string }[];
}

export interface GuidedLocationFields {
  region: string;
  country: string;
  latitude: number | null;
  longitude: number | null;
  street_address: string;
  administrative_area: string;
  city: string;
  postal_code: string;
  description: string;
}

export interface GuidedCartEntry extends GuidedObjectDraft {
  id: string;
  type: string;
  sco_ttp?: string[];
  ind_ttp?: string[];
  object_refs?: string[];
  ttp?: string;
  id_loc?: string;
  ta_loc?: string;
  impact_category?: string;
  extensions?: Record<string, import("./domain").JsonObject>;
}
export type GuidedCart = Record<string, Record<string, GuidedCartEntry[]>>;
export interface GuidedRelationshipDraft {
  type: string;
  id: string;
  targetId?: string;
  description?: string | null;
}
