import type {
  AdminCollection,
  AdminRoot,
  ApiRootConfig,
  RolePrivilege,
  ValueChangeEvent,
} from "../../types/admin";

/**
 * Collections assigned to an API root, sorted by title. A root's `rws` entries are what
 * assign collections to it, so membership is derived from them instead of a per-root request.
 */
export function collectionsInRoot(root: AdminRoot, all: AdminCollection[]): AdminCollection[] {
  const ids = new Set((root.rws ?? []).map((rw) => rw.cId));
  return all
    .filter((collection) => ids.has(collection.id))
    .sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""));
}

export function inputValue(event: ValueChangeEvent): string {
  const target = event.target;
  return target && "value" in target && typeof target.value === "string" ? target.value : "";
}

export function emptyApiRoot(): ApiRootConfig {
  return { title: "", description: "", versions: [], max_content_length: 1048576 };
}

/** Whether an API root's base URL name is made up of lowercase letters, numbers and hyphens only. */
export function isValidApiRootFragment(fragment: string): boolean {
  return /^[a-z0-9-]+$/.test(fragment);
}

export function emptyPrivilege(): RolePrivilege {
  return { api_root: "", collection_id: "", can_read: false, can_write: false };
}

/**
 * Address of the "add user" page in Keycloak's admin console, for the realm IMX signs in with.
 * Returns null when the issuer is not a Keycloak realm address (`<server>/realms/<realm>`).
 */
export function keycloakAddUserUrl(issuer: string): string | null {
  const match = /^(.+)\/realms\/([^/]+)\/?$/.exec(issuer);
  if (!match) return null;

  const [, server, realm] = match;
  return `${server}/admin/${realm}/console/#/${realm}/users/add-user`;
}
