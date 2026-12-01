/** All money is stored as integer cents to avoid float drift. */

export function toCents(value: number): number {
  return Math.round(value * 100);
}

/**
 * Parse an amount as banks export it: "1.234,56", "-1,234.56", "1234.56", "€ 12,00", "(12,00)".
 * Greek exports use comma decimals and dot thousands; Revolut uses dot decimals.
 */
export function parseAmount(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? toCents(raw) : null;
  let s = raw.trim().replace(/[€\s ]|EUR/gi, "");
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  if (s.endsWith("-")) { negative = true; s = s.slice(0, -1); }
  if (s.startsWith("-")) { negative = true; s = s.slice(1); }
  if (s.startsWith("+")) s = s.slice(1);

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) {
    // comma is the decimal separator
    s = s.replace(/\./g, "").replace(",", ".");
  } else {
    s = s.replace(/,/g, "");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return toCents(negative ? -n : n);
}

const fmt = new Intl.NumberFormat("el-GR", { style: "currency", currency: "EUR" });
export function formatCents(cents: number | null | undefined): string {
  return fmt.format((cents ?? 0) / 100 || 0);
}
