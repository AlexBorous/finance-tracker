/** Making bank descriptions readable, and finding "the same merchant" across transactions. */

const isAllCaps = (s: string) => s === s.toLocaleUpperCase("el") && /[A-ZΑ-Ω]/.test(s);

function titleCase(s: string) {
  return s.toLocaleLowerCase("el").replace(/(^|[\s*·(/-])(\p{L})/gu, (_, p, c: string) => p + c.toLocaleUpperCase("el"));
}

/**
 * "SKROUTZ  ATHIN GR" → { title: "Skroutz Athin", detail: null }
 * "Μπιλιαας · To DIMITRIOS S · DIMITRIOS STAVROGIANNIS" → { title: "Μπιλιαας", detail: "To Dimitrios S" }
 */
export function prettyDescription(raw: string): { title: string; detail: string | null } {
  const parts = raw.split(" · ").map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  let title = parts[0] ?? raw;
  // Eurobank card lines end in a two-letter country code.
  title = title.replace(/ (GR|LU|DE|LV|SW|IE|CY|NL|FR|IT|ES|GB|US|LT|IR|PO|ML)$/, "");
  if (isAllCaps(title)) title = titleCase(title);
  const rest = parts.slice(1).filter((p, i, a) => a.findIndex((x) => x.toLowerCase().startsWith(p.toLowerCase().slice(0, 10))) === i);
  const detail = rest.length ? rest.map((p) => (isAllCaps(p) ? titleCase(p) : p)).join(" · ") : null;
  return { title, detail };
}

/**
 * The merchant word used for "same for similar": the first word of 3+ letters,
 * skipping Revolut's "To"/"From" and payment-processor prefixes.
 */
export function merchantKey(raw: string): string | null {
  const first = raw.split(" · ")[0].replace(/^(www\.|sqsp\*|paypal \*|s2p\*|sp )/i, "");
  if (/^(to|from|sent|refund|top-?up)\b/i.test(first)) return null;
  const m = first.match(/[\p{L}][\p{L}\d.&'-]{2,}/u);
  return m ? m[0].replace(/\.$/, "") : null;
}

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
