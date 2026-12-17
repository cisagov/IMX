import type { SearchHit, TaxiiCollection, TaxiiStatus } from "./api";

export interface Submission {
  type?: string;
  user?: string;
  userID?: string;
  docName: string;
  taxiiServer: string;
  taxiiName?: string;
  root: string;
  url: string;
  collection: TaxiiCollection | string | null;
  collectionTitle?: string;
  res: TaxiiStatus & { message?: string };
  "@created_timestamp"?: string;
  "@updated_timestamp"?: string;
  root_collection?: string;
}
export type SubmissionHit = SearchHit<Submission>;
export interface SubmissionAggregate {
  data: {
    total: number;
    day: { date: string; count: number }[];
    status: { complete: number; pending: number; unknown: number };
  };
}
// Older submissions store the collection as a JSON string.
function readCollection(collection: Submission["collection"]): Submission["collection"] {
  if (typeof collection !== "string" || !collection.trim().startsWith("{")) return collection;

  try {
    return JSON.parse(collection);
  } catch {
    return collection;
  }
}
export function submissionCollectionId(collection: Submission["collection"]): string {
  const value = readCollection(collection);
  return typeof value === "string" ? value : (value?.id ?? "");
}
export function submissionCollectionTitle(collection: Submission["collection"]): string {
  const value = readCollection(collection);
  return typeof value === "string" ? value : (value?.title ?? value?.id ?? "");
}
