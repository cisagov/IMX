import type { TaxiiCollection, TaxiiUser } from "./api";
import type { StixObject } from "./stix";

export interface AdminCollection extends TaxiiCollection {
  alias?: string;
  new?: boolean;
}

export interface CollectionRoles {
  cId: string;
  readers: string[];
  writers: string[];
}

export interface ApiRootConfig {
  title: string;
  description: string;
  versions: string[];
  max_content_length: number;
  alias?: string;
}

export interface AdminRoot {
  fragment: string;
  apiRoot: ApiRootConfig;
  rws: CollectionRoles[] | null;
  collections?: AdminCollection[];
}

export interface RootCollections {
  fragment: string;
  collections: AdminCollection[];
}

export interface RolePrivilege {
  api_root: string;
  collection_id: string;
  can_read: boolean;
  can_write: boolean;
}

export interface RoleDetails {
  role?: string;
  privileges: RolePrivilege[];
}

export interface AdminUser extends Omit<TaxiiUser, "password"> {
  id?: string;
  password?: string | null;
}

export interface ServerValidation {
  title: string;
  checkLenientValue: string;
  failLenientValue?: string;
  doCheck: boolean;
  doFail: string;
  disableBoth?: boolean;
}

export type ValueChangeEvent = Event | { target: { value: string } };

/** A marking group on the TAXII server: a named set of users and marking definitions. */
export interface AdminGroup {
  name: string;
  /** Usernames. */
  users: string[];
  /** Marking definition ids. */
  markings: string[];
}

/** One page of a TAXII 2.1 objects response. */
export interface TaxiiEnvelope {
  more?: boolean;
  /** Opaque token for the next page, present when `more` is true. */
  next?: string;
  objects?: StixObject[];
}

/** Where IMX publishes CUI marking definitions, as stored on the IMX server. */
export interface CuiDestination {
  /** API root fragment. */
  api: string;
  collection: AdminCollection;
  reportNo?: number;
}

/** What the IMX database answers after a document is written or deleted. */
export interface DocWriteResult {
  _index: string;
  _id: string;
  /** For example "created", "updated" or "deleted". */
  result: string;
}

/** What the IMX database answers after an index is deleted. */
export interface IndexDeleteResult {
  acknowledged: boolean;
}

/** Result of adding a new role to the OIDC provider. `provider` is null when none is in use. */
export interface SsoRoleCreated {
  role: string;
  provider: "keycloak" | null;
  created: boolean;
}

/** Result of removing a role from the OIDC provider. `provider` is null when none is in use. */
export interface SsoRoleDeleted {
  role: string;
  provider: "keycloak" | null;
  deleted: boolean;
}

/** The parts of a collection that are saved one at a time, named as the TAXII server names them. */
export type CollectionUpdateType =
  | "setAlias"
  | "setTitle"
  | "setDescription"
  | "addMedia_type"
  | "setCan_read"
  | "setCan_write";

/**
 * A user created from an uploaded certificate. Send `pem` for a .crt file or `p12` for a
 * PKCS#12 file.
 */
export interface Pkcs12UserPayload {
  roles: string[];
  password?: string;
  pem?: string;
  p12?: string;
}

/** What the admin pages read from the TAXII server's answer after a user is saved. */
export interface SavedUser {
  user?: string;
  password?: string;
}

/**
 * Configuration of a TAXII sync job, which copies objects from a remote collection into a
 * local one.
 */
export interface ClientJobConfig {
  remote: {
    uuid: string;
    "upsert-info": { url: string };
    "accept-info": { url: string };
  };
  /** The remote TAXII server to read from. */
  info: { url: string; username: string; password: string };
  /** Remote API root. */
  fragment: string;
  /** Remote collection id. */
  cId: string;
  workerCount: number;
  /** ISO 8601 duration, for example "PT24H". */
  workerDuration: string;
}

/** A TAXII sync job as listed by the TAXII server. Only `configuration` is read by IMX. */
export interface ClientJob {
  [field: string]: unknown;
  configuration: ClientJobConfig;
}

/** The time window a TAXII sync job works through. */
export interface ClientJobSnapshot {
  uuid: string;
  workerParams: {
    begin: string;
    end: string;
    /** TAXII query parameters, for example `added_after` or `limit`. */
    filters: Record<string, string[]>;
  }[];
  nextWorker: string;
}
