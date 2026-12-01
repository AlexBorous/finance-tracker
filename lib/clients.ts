import { getDb } from "./db";
import type { ClientConfig } from "./config";
import { toCents } from "./money";

/** Checks a parsed clients.json before anything is written. Throws a readable error. */
export function parseClientsConfig(value: unknown): ClientConfig[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error("clients.json must be a non-empty list of clients.");
  const ids = new Set<string>();
  for (const [i, c] of value.entries()) {
    const where = `Client ${i + 1}`;
    if (!c || typeof c !== "object") throw new Error(`${where} is not an object.`);
    for (const key of ["id", "name", "afm", "line_description"] as const)
      if (typeof c[key] !== "string" || !c[key].trim()) throw new Error(`${where} needs a "${key}".`);
    if (!/^\d{9}$/.test(c.afm)) throw new Error(`${where} has an invalid ΑΦΜ "${c.afm}".`);
    if (typeof c.monthly_net !== "number" || !Number.isFinite(c.monthly_net) || c.monthly_net < 0)
      throw new Error(`${where} needs a "monthly_net" amount.`);
    if (c.net_schedule !== undefined) {
      if (!c.net_schedule || typeof c.net_schedule !== "object" || Array.isArray(c.net_schedule))
        throw new Error(`${where} has a "net_schedule" that is not a month → amount map.`);
      for (const [month, net] of Object.entries(c.net_schedule))
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || typeof net !== "number" || !Number.isFinite(net) || net < 0)
          throw new Error(`${where} has an invalid "net_schedule" entry "${month}".`);
    }
    if (c.hourly_rate !== undefined && (typeof c.hourly_rate !== "number" || !Number.isFinite(c.hourly_rate) || c.hourly_rate <= 0))
      throw new Error(`${where} has an invalid "hourly_rate".`);
    if (ids.has(c.id)) throw new Error(`Client id "${c.id}" appears twice.`);
    ids.add(c.id);
  }
  return value as ClientConfig[];
}

/**
 * Upserts clients into the database. Clients missing from the list are deactivated,
 * never deleted, so their invoices stay.
 */
export function syncClients(clients: ClientConfig[]): void {
  const db = getDb();
  const upsert = db.prepare(`
    INSERT INTO clients (id, name, afm, doy, address, email, line_description, monthly_net_cents, vat_rate,
      withholding_rate, issue_day, payment_terms_days, active, item_code, remarks_template, withholding_label,
      bill_in_arrears, amount_varies, net_schedule, hourly_rate_cents)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, afm=excluded.afm, doy=excluded.doy, address=excluded.address,
      email=excluded.email, line_description=excluded.line_description, monthly_net_cents=excluded.monthly_net_cents,
      vat_rate=excluded.vat_rate, withholding_rate=excluded.withholding_rate, issue_day=excluded.issue_day,
      payment_terms_days=excluded.payment_terms_days, active=excluded.active, item_code=excluded.item_code,
      remarks_template=excluded.remarks_template, withholding_label=excluded.withholding_label,
      bill_in_arrears=excluded.bill_in_arrears, amount_varies=excluded.amount_varies,
      net_schedule=excluded.net_schedule, hourly_rate_cents=excluded.hourly_rate_cents
  `);
  db.transaction(() => {
    for (const c of clients) {
      upsert.run(
        c.id, c.name, c.afm, c.doy ?? null, c.address ?? null, c.email ?? null,
        c.line_description, toCents(c.monthly_net), c.vat_rate ?? 0.24,
        c.withholding_rate ?? 0.2, c.issue_day ?? 28, c.payment_terms_days ?? 15, c.active === false ? 0 : 1,
        c.item_code ?? null, c.remarks_template ?? null, c.withholding_label ?? null,
        c.bill_in_arrears ? 1 : 0, c.amount_varies ? 1 : 0, c.net_schedule ? JSON.stringify(c.net_schedule) : null,
        c.hourly_rate ? toCents(c.hourly_rate) : null,
      );
    }
    const ids = clients.map((c) => c.id);
    db.prepare(`UPDATE clients SET active = 0 WHERE id NOT IN (${ids.map(() => "?").join(",") || "''"})`).run(...ids);
  })();
}
