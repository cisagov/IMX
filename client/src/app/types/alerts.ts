import type { SearchHit } from "./api";
export interface Alert {
  query: { type: string; apiRoot: string; collectionID: string; url?: string };
  hits: number;
  read: boolean;
  timestamp?: string;
  user?: string;
  status?: string;
}
export interface AlertSubscription {
  taxiiServer: string;
  type: string;
  sub: { apiRootPath: string; collection: string };
  users?: string[];
  "@created_timestamp"?: string;
}
export type AlertHit = SearchHit<Alert>;
export type AlertSubscriptionHit = SearchHit<AlertSubscription>;
export interface AlertMutation {
  status: number;
  message?: string;
  data?: unknown;
}
