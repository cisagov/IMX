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

export function inputValue(event: ValueChangeEvent): string {
  const target = event.target;
  return target && "value" in target && typeof target.value === "string" ? target.value : "";
}

export function emptyApiRoot(): ApiRootConfig {
  return { title: "", description: "", versions: [], max_content_length: 1048576 };
}

export function emptyPrivilege(): RolePrivilege {
  return { api_root: "", collection_id: "", can_read: false, can_write: false };
}
