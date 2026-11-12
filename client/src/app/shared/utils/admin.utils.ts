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

export function emptyPrivilege(): RolePrivilege {
  return { api_root: "", collection_id: "", can_read: false, can_write: false };
}
