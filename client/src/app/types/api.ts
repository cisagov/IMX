/** Normalized details shared by HTTP and non-HTTP error reporting. */
export interface ApiError {
  status: number;
  http_status: number;
  name: string;
  message: string;
  description: string;
  url: string;
}

export function toApiError(error: unknown): ApiError {
  const details = typeof error === "object" && error !== null ? error : {};
  const body: unknown = Reflect.get(details, "error");
  const payload = typeof body === "object" && body !== null ? body : {};
  const text = (key: string): string => {
    const value: unknown = Reflect.get(details, key) ?? Reflect.get(payload, key);
    return typeof value === "string" ? value : "";
  };
  const numeric = (key: string): number => {
    const value: unknown = Reflect.get(details, key) ?? Reflect.get(payload, key);
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  };
  return {
    status: numeric("status") || numeric("http_status"),
    http_status: numeric("http_status") || numeric("status"),
    name: text("name") || "Error",
    message: text("message") || (typeof error === "string" ? error : "Unknown error"),
    description: text("description"),
    url: text("url"),
  };
}

/**
 * The message the server put in an error response. Requests made with `responseType: "text"`
 * receive that JSON body as an unparsed string, so it is parsed here when necessary.
 */
export function serverErrorMessage(error: unknown): string | undefined {
  let body: unknown =
    typeof error === "object" && error !== null ? Reflect.get(error, "error") : undefined;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return undefined;
    }
  }
  const message: unknown =
    typeof body === "object" && body !== null ? Reflect.get(body, "message") : undefined;
  return typeof message === "string" && message ? message : undefined;
}

export interface TaxiiCollection {
  id: string;
  title?: string;
  description?: string;
  can_read?: boolean;
  can_write?: boolean;
  media_types?: string[];
}

/** Validate collection responses before exposing remote fields to the UI. */
export function readTaxiiCollections(value: unknown): TaxiiCollection[] | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const collections: unknown = Reflect.get(value, "collections");
  if (!Array.isArray(collections)) return undefined;
  const valid = (collection: unknown): collection is TaxiiCollection => {
    if (typeof collection !== "object" || collection === null) return false;
    if (typeof Reflect.get(collection, "id") !== "string") return false;
    for (const key of ["title", "description"]) {
      const field: unknown = Reflect.get(collection, key);
      if (field !== undefined && typeof field !== "string") return false;
    }
    for (const key of ["can_read", "can_write"]) {
      const field: unknown = Reflect.get(collection, key);
      if (field !== undefined && typeof field !== "boolean") return false;
    }
    const mediaTypes: unknown = Reflect.get(collection, "media_types");
    return (
      mediaTypes === undefined ||
      (Array.isArray(mediaTypes) && mediaTypes.every((type) => typeof type === "string"))
    );
  };
  return collections.every(valid) ? collections : undefined;
}

export interface TaxiiPermission {
  "api-root": string;
  collections: TaxiiCollection[];
}

export interface TaxiiRoot {
  "api-root": string;
  title: string;
  description?: string;
  collections: TaxiiCollection[];
}

export interface PublishRoot {
  description?: string;
  apiPath: string;
  title: string;
  childRoot: string;
  collections: TaxiiCollection[];
}

export interface TaxiiSelection {
  url: string;
  username: string;
  password: string;
  certificate: string | null;
  apiRoot: string;
  childRoot: string;
  availableCollections: TaxiiCollection[];
  collection: TaxiiCollection | null;
}

export type RootCollectionPairs = Record<string, string[]>;
export interface StixSearchHit {
  object: import("./stix").StixObject;
  fcPairs: RootCollectionPairs;
}
export interface StixSearchResponse {
  body?: { founds: StixSearchHit[] } | null;
}

export interface TaxiiUser {
  user: string;
  authType?: string;
  password?: string;
  roles: string[];
}

export interface SearchHit<T> {
  _id: string;
  _source: T;
}

export interface SearchResult<T> {
  total: { value: number; relation?: string };
  hits: SearchHit<T>[];
}

export interface TaxiiStatus {
  id: string;
  status: string;
  total_count: number;
  success_count: number;
  failure_count: number;
  pending_count: number;
  request_timestamp: string;
  failures: unknown[];
  original_submission?: unknown;
}

export function readTaxiiStatus(value: unknown): TaxiiStatus | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const field = (key: string): unknown => Reflect.get(value, key);
  const id = field("id");
  const status = field("status");
  if (typeof id !== "string" || typeof status !== "string") return undefined;
  const count = (key: string): number => {
    const number = field(key);
    return typeof number === "number" && Number.isFinite(number) && number >= 0 ? number : 0;
  };
  const timestamp = field("request_timestamp");
  const failures = field("failures");
  return {
    ...value,
    id,
    status,
    total_count: count("total_count"),
    success_count: count("success_count"),
    failure_count: count("failure_count"),
    pending_count: count("pending_count"),
    request_timestamp: typeof timestamp === "string" ? timestamp : "",
    failures: Array.isArray(failures) ? failures : [],
  };
}
