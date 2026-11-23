/** Direction label stored in a sort key such as `"title-des"`. */
export type SortLabel = "asc" | "des";

/**
 * Advances a column header's click cycle: first click sorts by the column (`first` label),
 * second click flips it, third click clears the sort (`""`). Clicking another column starts over.
 */
export function nextSortKey(sortKey: string, col: string, first: SortLabel = "des"): string {
  const second: SortLabel = first === "des" ? "asc" : "des";
  if (sortKey === `${col}-${first}`) return `${col}-${second}`;
  if (sortKey === `${col}-${second}`) return "";
  return `${col}-${first}`;
}

/** The direction label of a sort key, or `null` when nothing is sorted. */
export function sortKeyLabel(sortKey: string): SortLabel | null {
  if (sortKey.endsWith("-asc")) return "asc";
  if (sortKey.endsWith("-des")) return "des";
  return null;
}

/**
 * Sorts rows in place by the value `valueOf` returns for each row: A to Z, or Z to A when
 * `reverse` is set. Numbers compare numerically; everything else compares as lowercase text.
 */
export function sortRows<T>(rows: T[], valueOf: (row: T) => unknown, reverse = false): T[] {
  const sign = reverse ? -1 : 1;
  return rows.sort((a, b) => sign * compareValues(valueOf(a), valueOf(b)));
}

function compareValues(a: unknown, b: unknown): number {
  const left = typeof a === "number" ? a : String(a ?? "").toLowerCase();
  const right = typeof b === "number" ? b : String(b ?? "").toLowerCase();
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}
