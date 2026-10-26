import type { StixObject } from "../../types/stix";
import type { Bundle } from "../../models/bundle";

export type IndicatorType = "hash" | "ip" | "domain" | "url" | "other";
export type GroupSelectState = "all" | "some" | "none";

export interface StixTypeGroup {
  type: string;
  label: string;
  collapseKey: string;
  objects: StixObject[];
}

export interface IndicatorGroup {
  key: string;
  type: IndicatorType;
  value: string;
  label: string;
  typeBadge: string;
  typeBadgeClass: string;
  excluded: boolean;
  visibleCount: number;
  visibleSelectedCount: number;
  selectState: GroupSelectState;
  types: StixTypeGroup[];
}

export type IpRelationKey =
  | "resolutions"
  | "communicatingFiles"
  | "referrerFiles"
  | "historicalWhois"
  | "historicalSslCerts";
export type DomainRelationKey =
  | "resolutions"
  | "subdomains"
  | "communicatingFiles"
  | "referrerFiles"
  | "historicalWhois"
  | "historicalSslCerts";
export type UrlRelationKey = "servingIp" | "hostDomain";
export type RelationKey = IpRelationKey | DomainRelationKey | UrlRelationKey;

/** Indicator kinds that have VT relationship lookups, and all kinds that have results. */
export type RelationKind = "ip" | "domain" | "url";
export type ResultKind = "hash" | RelationKind;

/** How to fetch one relation: log label, VT call, and an optional step run after every
 *  page (e.g. converting the new rows to STIX). URL fetches ignore limit and cursor. */
export interface RelationConfig {
  label: string;
  fetch: (value: string, limit: number, cursor?: string | null) => Promise<VtApiResponse>;
  afterLoad?: (value: string) => void;
}

/** Paginated state of one VT relationship lookup (e.g. an IP's resolutions). */
export interface RelationState {
  data: any;
  loading: boolean;
  loadingMore: boolean;
  error?: string;
  cursor: string | null;
}

export interface VtHashResult {
  hash: string;
  hashResult: any;
  ttpResult: any;
  hasData: boolean;
}

export interface VtIpResult {
  ip: string;
  ipResult: any;
  hasData: boolean;
  relations?: Partial<Record<IpRelationKey, RelationState>>;
}

export interface VtDomainResult {
  domain: string;
  domainResult: any;
  hasData: boolean;
  relations?: Partial<Record<DomainRelationKey, RelationState>>;
}

export interface VtUrlResult {
  url: string;
  urlResult: any;
  hasData: boolean;
  relations?: Partial<Record<UrlRelationKey, RelationState>>;
}

export interface VtHashSearchResult {
  success: boolean;
  errors: string[];
  fileIds: string[];
  newFiles: StixObject[];
  newIndicators: StixObject[];
  newMalwareAnalyses: StixObject[];
  newMalware: StixObject[];
  vtData: VtHashResult;
}

export interface VtIpSearchResult {
  success: boolean;
  errors: string[];
  ipObj: StixObject | null;
  whoisNoteObj: StixObject | null;
  vtData: VtIpResult;
}

export interface VtDomainSearchResult {
  success: boolean;
  errors: string[];
  domainObj: StixObject | null;
  x509CertObj: StixObject | null;
  whoisNoteObj: StixObject | null;
  vtData: VtDomainResult;
}

export interface VtUrlSearchResult {
  success: boolean;
  errors: string[];
  urlObj: StixObject | null;
  finalUrlObj: StixObject | null;
  vtData: VtUrlResult;
}

export type VtRelationSearchResult = VtIpSearchResult | VtDomainSearchResult | VtUrlSearchResult;

/** What every VtSearchService call resolves with. `data` is the raw VT payload, untyped for now. */
export interface VtApiResponse {
  data: any;
  meta?: { cursor?: string | null };
  message?: string;
  status?: number;
}

/** Dialog state the embedded (json-modal) host keeps between tab switches. */
export interface VtDialogCache {
  parsedObjects: Record<string, StixObject[]>;
  allObjects: StixObject[];
  selectedObjects: string[];
  tempBundle: Bundle;
  isParsed: boolean;
  isConfirm: boolean;
  textBody: string;
  vtResultsByHash: Map<string, VtHashResult>;
  vtResultsByIp: Map<string, VtIpResult>;
  expandedHashes: Set<string>;
  expandedIps: Set<string>;
  ipResultTabs: Map<string, string>;
  hashStixObjectIds: Map<string, string[]>;
  ipStixObjectIds: Map<string, string[]>;
  hashIncluded: Map<string, boolean>;
  ipIncluded: Map<string, boolean>;
  hashExcludedObjectsStore: Map<string, StixObject[]>;
  ipExcludedObjectsStore: Map<string, StixObject[]>;
  vtResultsByDomain: Map<string, VtDomainResult>;
  expandedDomains: Set<string>;
  domainResultTabs: Map<string, string>;
  domainStixObjectIds: Map<string, string[]>;
  domainIncluded: Map<string, boolean>;
  domainExcludedObjectsStore: Map<string, StixObject[]>;
  vtResultsByUrl: Map<string, VtUrlResult>;
  expandedUrls: Set<string>;
  urlResultTabs: Map<string, string>;
  urlStixObjectIds: Map<string, string[]>;
  urlIncluded: Map<string, boolean>;
  urlExcludedObjectsStore: Map<string, StixObject[]>;
  selectAll: boolean;
}
