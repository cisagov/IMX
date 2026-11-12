import type { TaxiiCollection, TaxiiUser } from "./api";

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
