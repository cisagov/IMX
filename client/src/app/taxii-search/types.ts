import type { HttpHeaders } from "@angular/common/http";
import { StixSearchHit, TaxiiCollection, TaxiiRoot, TaxiiStatus } from "../types/api";
import { StixObject } from "../types/stix";
import { Submission } from "../types/submissions";

/** An API root as the server's connect call returns it, with its collections keyed by title. */
export interface ConnectedRoot {
  title: string;
  description?: string;
  url: string;
  versions?: string[];
  max_content_length?: number;
  collections: Record<string, TaxiiCollection>;
}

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

/** One entry of a TAXII manifest: when a version of an object was added to a collection. */
export interface ManifestEntry {
  id: string;
  date_added: string;
  version?: string;
  media_type?: string;
  /** `date_added` in local time, filled in by the query view */
  localDate?: string;
}

/** Response to a TAXII manifest query. */
export interface ManifestResponse {
  more?: boolean;
  objects?: ManifestEntry[];
}

/**
 * Response to a TAXII object query. A collection query fills `objects`, `more` and `next` (the
 * TAXII envelope); a global search fills `founds` and `total`.
 */
export interface QueryStixResponse {
  more?: boolean;
  next?: string;
  objects?: QueryObject[];
  founds?: StixSearchHit[];
  total?: number;
  /** HTTP response headers, e.g. `X-TAXII-Date-Added-Last` */
  headers: HttpHeaders;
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

/** A row of the submissions table: a saved submission with its detailed TAXII status. */
export type SubmissionRow = Omit<Submission, "res"> & { res: TaxiiStatusDetails };
