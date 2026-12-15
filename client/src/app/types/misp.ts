import type { StixObject } from "./stix";

export interface MispIndicator {
  value: string;
  type?: string;
}
export interface IndicatorClassification {
  ips: string[];
  ipv4: string[];
  ipv6: string[];
  sha1: string[];
  sha256: string[];
  md5: string[];
  invalid: string[];
  cidr: string[];
  hasMixed: boolean;
}
export interface MispAttribute {
  id: string | number;
  category: string;
  type: string;
  value: string;
  comment?: string;
}
export interface MispTag {
  id: string | number;
  name: string;
  colour?: string;
  font?: string;
}
export interface MispGalaxyCluster {
  id: string | number;
  tag_id: string | number;
  value: string;
}
export interface MispGalaxy {
  uuid: string;
  name: string;
  GalaxyCluster?: MispGalaxyCluster[];
}
export interface MispEvent {
  id?: string | number;
  uuid?: string;
  info?: string;
  date?: string;
  threat_level_id?: string | number;
  attribute_count?: string | number;
  Org?: { name: string };
  Orgc?: { name: string };
  Galaxy?: MispGalaxy[];
  Tag?: MispTag[];
  Attribute?: MispAttribute[];
  Object?: { Attribute?: MispAttribute[] }[];
}
export interface MispEventView extends MispEvent {
  id: string | number;
  Org: { name: string };
  Orgc: { name: string };
  Galaxy: MispGalaxy[];
  Tag: MispTag[];
  Attribute: MispAttribute[];
  Object: { Attribute?: MispAttribute[] }[];
}
export interface StixBundle {
  type?: string;
  id?: string;
  objects: StixObject[];
}
export interface MispSearchResponse {
  misp?: { Event?: MispEvent };
  stix?: StixBundle;
  value?: string;
}
export interface MispSearchResult {
  misp: MispEventView;
  stix: StixBundle;
  value: string;
  eventId: string;
  expanded: boolean;
  checked: boolean;
  selectAll: boolean;
  tab: "misp" | "stix";
  checkedObjectsMap: Map<string, { checked: boolean; object: StixObject }>;
  additionalValues: MispIndicator[];
}
export interface StixCategory {
  type: string;
  objects: StixObject[];
}
export interface MispStixView {
  objects: StixCategory[];
  collapsedTypes: Set<string>;
  collapsedObjects: Set<string>;
}
export interface StixToMispRequest {
  bundle: StixBundle;
  title: string;
  producer: string;
}

export interface MispSubmission {
  user: string;
  userId?: string;
  docName: string;
  url: string;
  misp: string;
  status: string;
  eventId: string | number | null;
  "@created_timestamp": string;
  "@updated_timestamp"?: string;
}
export interface MispSubmissionPage {
  status: number;
  data: MispSubmission[];
  hasMore: boolean;
}
export interface MispServer {
  url: string;
  api?: string;
  configured?: boolean;
}
