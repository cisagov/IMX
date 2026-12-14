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
export function submissionCollectionId(collection: Submission["collection"]): string {
  return typeof collection === "string" ? collection : (collection?.id ?? "");
}
export function submissionCollectionTitle(collection: Submission["collection"]): string {
  return typeof collection === "string" ? collection : (collection?.title ?? collection?.id ?? "");
}
