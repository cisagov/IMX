import type { GuidedStixObject } from "./guided-stix";

export interface AnalystStixObject extends GuidedStixObject {
  evidenceId?: string;
  indicatorId?: string;
  nameValue?: string;
  expanded?: boolean;
  pattern?: string;
  valid_from?: string;
}
export interface AnalystIndicator extends AnalystStixObject {
  pattern: string;
}
export interface AnalystObjectRow {
  id: string;
  evidenceId: string;
  name: string;
  description?: string;
  expanded: boolean;
  checked: boolean;
}
export interface AnalystObjectGroup {
  expanded: boolean;
  checked: boolean;
  objects: AnalystObjectRow[];
}
export interface IdNamePair {
  id: string;
  name: string;
}
export interface AnalystEvidence {
  cves?: { values: string[] };
  sourceTitle?: string;
  sourceId?: string;
  type?: string;
  textLoading?: boolean;
  csvLoading?: boolean;
  stixLoading?: boolean;
  id: string;
  tlp: string;
  reportedDate?: { date: string };
  description?: { name: string };
  title?: { name: string };
  checked: boolean;
  expandedResult: string;
  indicatorExpanded: boolean;
  threatActorExpanded: string;
  cveExpanded: boolean;
  indicatorChecked: boolean;
  objectsList: Map<string, AnalystObjectGroup>;
  indicatorList: Record<string, AnalystIndicator[]>;
  indicatorTypes: { type: string; expanded: boolean; checked: boolean }[];
  indicatorNum: number;
  indicatorIds?: Map<string, Map<string, string>>;
  hasNoIndicator?: boolean;
  attackPattern?: { idNamePairs: IdNamePair[] };
  targets?: { idNamePairs: IdNamePair[] };
  actors?: { idNamePairs: IdNamePair[] };
  threatActorCountry?: string[];
  threatActorTargets?: IdNamePair[];
  threatActorAttackPatterns?: IdNamePair[];
  /** Set instead of the evidence fields when Analyst1 cannot return the evidence. */
  message?: string;
}
export interface AnalystEvidenceSearchResponse {
  results: AnalystEvidence[];
  page: number;
  totalPages: number;
  totalResults: number;
}
export interface AnalystThreatActor {
  country?: { name?: string };
  targets: IdNamePair[];
  attackPatterns: IdNamePair[];
}
export interface AnalystBundle {
  id?: string;
  type?: string;
  objects: AnalystStixObject[];
  tlp?: string;
  attackPatterns?: IdNamePair[];
}
export interface AnalystIndicatorId {
  id: string;
  type: string;
  value: { name: string };
}
export interface AnalystEvidencePackage {
  evPkgs: { evID: string; indIDs: string[] }[];
  forExport: boolean;
}
