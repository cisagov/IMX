import type { StixObject } from "../../types/stix";

export type IndicatorType = "hash" | "ip" | "domain" | "url" | "other";
export type GroupSelectState = "all" | "some" | "none";

export interface StixTypeGroup {
  type: string;
  label: string;
  collapseKey: string;
  objects: any[];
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
  vtData: { hash: string; hashResult: unknown; ttpResult: unknown; hasData: boolean };
}
