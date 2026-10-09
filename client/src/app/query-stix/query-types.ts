import { isStixObject } from "../types/stix";

export interface QueryParameters {
  addedAfter: string | Date;
  limit: string;
  next: string;
  id: string;
  type: string[];
  version: string;
  specific_version: string | Date;
  specification_version: string;
  more: boolean;
  date_added_last: string;
}

export interface LatencyRoot {
  collections_endpoint: { label: string };
  objects_endpoint: {
    label: string;
    sumResponseMillis: number;
    n: number;
    errors: Record<string, number>;
  }[];
}

/** Resolve each requested object before handing the completed selection to a bundle. */
export async function fetchStixObjects(
  ids: readonly string[],
  load: (id: string) => Promise<unknown>,
  onError: (id: string, error: unknown) => void,
): Promise<import("../types/stix").StixObject[]> {
  const objects: import("../types/stix").StixObject[] = [];
  for (const id of ids) {
    try {
      const response = await load(id);
      if (typeof response !== "object" || response === null || !("objects" in response)) continue;
      const candidates: unknown = response.objects;
      if (!Array.isArray(candidates)) continue;
      const object = candidates.find(isStixObject);
      if (object) objects.push(object);
    } catch (error) {
      onError(id, error);
    }
  }
  return objects;
}
