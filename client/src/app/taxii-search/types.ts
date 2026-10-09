import { TaxiiRoot, TaxiiStatus } from "../types/api";
import { StixObject } from "../types/stix";

export interface TaxiiRootDetails extends TaxiiRoot {
  versions?: string[];
  max_content_length?: number;
}

export interface TaxiiDiscovery {
  title?: string;
  description?: string;
  contact?: string;
}

export interface QueryObject extends StixObject {
  ogI?: number;
  checked?: boolean;
  media_type?: string;
  published?: string;
  manifest_published?: string;
  date_added?: string;
  version?: string;
}

export interface StatusObject {
  id: string;
  message?: string;
}

export interface TaxiiStatusDetails extends Omit<TaxiiStatus, "failures"> {
  failures: StatusObject[];
  successes?: StatusObject[];
  pendings?: StatusObject[];
}

export interface TaxiiSubmission {
  docName: string;
  res: TaxiiStatusDetails;
}
