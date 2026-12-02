/**
 * Case- and accent-insensitive text matching for Greek and Latin text ("καφες" finds "Καφές").
 * Matching runs in JavaScript: SQLite's lower() only folds ASCII, and Cloudflare's durable SQLite
 * has no custom functions. Bank descriptions repeat a lot, so folded values are cached.
 */
const MAX_CACHED = 20_000;
const folded = new Map<string, string>();

export function foldText(value: string | null | undefined): string {
  if (!value) return "";
  let result = folded.get(value);
  if (result === undefined) {
    result = value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("el-GR").replaceAll("ς", "σ");
    if (folded.size >= MAX_CACHED) folded.clear();
    folded.set(value, result);
  }
  return result;
}

/** True when any value contains the query, ignoring case and accents. Pass the query already folded. */
export function matchesText(foldedQuery: string, ...values: (string | null | undefined)[]): boolean {
  return values.some((value) => foldText(value).includes(foldedQuery));
}

/** SQL placeholders for an IN list: "?,?,?". An empty list gives NULL, which matches nothing. */
export const placeholders = (count: number) => (count ? Array(count).fill("?").join(",") : "NULL");
