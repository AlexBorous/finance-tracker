"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { CATEGORY_BY_ID } from "@/lib/categories";
import { importCsv } from "@/lib/importer";
import { draftInvoicesForPeriod, matchInvoicePayments, reopenInvoice, updateDraft } from "@/lib/invoices";
import { athensDate } from "@/lib/tax-plan";
import { applySortedCategories, merchantRuleFor, rememberForMerchant } from "@/lib/transaction-edit";

function str(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}

export async function categoriseTransaction(form: FormData) {
  const id = Number(str(form, "id"));
  const category = str(form, "category");
  const cat = CATEGORY_BY_ID.get(category);
  if (!cat) throw new Error("Unknown category");
  const db = getDb();
  db.prepare("UPDATE transactions SET revision=revision+1, category = ?, scope = ?, needs_review = 0, rule_id = NULL WHERE id = ?").run(cat.id, cat.scope, id);
  if (str(form, "similar") === "1") {
    const tx = db.prepare("SELECT description, amount_cents FROM transactions WHERE id = ?").get(id) as { description: string; amount_cents: number } | undefined;
    const rule = tx && merchantRuleFor(tx.description, tx.amount_cents, cat.id);
    if (rule) rememberForMerchant(rule);
  }
  revalidatePath("/", "layout");
}

/** "Confirm all": the rows of one shop in review get its category, and new ones stop asking. */
export async function confirmMerchant(form: FormData) {
  const tx = getDb().prepare("SELECT description, amount_cents, category FROM transactions WHERE id = ? AND category IS NOT NULL").get(Number(str(form, "id"))) as
    { description: string; amount_cents: number; category: string } | undefined;
  const rule = tx && merchantRuleFor(tx.description, tx.amount_cents, tx.category);
  if (rule) rememberForMerchant(rule);
  revalidatePath("/", "layout");
}

export async function confirmTransaction(form: FormData) {
  getDb().prepare("UPDATE transactions SET revision=revision+1, needs_review = 0 WHERE id = ? AND category IS NOT NULL").run(Number(str(form, "id")));
  revalidatePath("/", "layout");
}

export async function askAccountantAbout(form: FormData) {
  const db = getDb();
  const id = Number(str(form, "id"));
  const tx = db.prepare("SELECT t.*, a.name account FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE t.id = ?").get(id) as
    | { date: string; description: string; amount_cents: number; account: string }
    | undefined;
  if (!tx) return;
  db.prepare("INSERT INTO audit_items (topic, question, context, transaction_id) VALUES ('categorisation', ?, ?, ?)").run(
    str(form, "question") || `Πώς πρέπει να καταχωριστεί λογιστικά αυτή η συναλλαγή; Αναγνωρίζεται ως επαγγελματική δαπάνη και υπάρχει δικαίωμα έκπτωσης ΦΠΑ;`,
    `${tx.date} · ${tx.account} · ${tx.description} · ${(tx.amount_cents / 100).toFixed(2)} €`,
    id,
  );
  revalidatePath("/", "layout");
}

export async function uploadCsv(form: FormData) {
  const accountId = str(form, "account");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) redirect("/import?error=" + encodeURIComponent("Choose a CSV file first."));
  let params: string;
  try {
    const r = importCsv(await (file as File).text(), accountId, (file as File).name);
    params = new URLSearchParams({
      ok: "1", file: r.file, inserted: String(r.inserted), duplicates: String(r.duplicates),
      skipped: String(r.skipped.length), review: String(r.needsReview), matched: String(r.invoicesMatched),
    }).toString();
  } catch (e) {
    params = "error=" + encodeURIComponent((e as Error).message);
  }
  revalidatePath("/", "layout");
  redirect("/import?" + params);
}

export async function draftInvoices(form: FormData) {
  draftInvoicesForPeriod(str(form, "period"));
  revalidatePath("/", "layout");
}

/** Fills in categories for uncategorised transactions from an uploaded sorting file. */
export async function uploadSortedCategories(form: FormData) {
  const file = form.get("file");
  let params: string;
  try {
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose the sorting file first.");
    if (file.size > 1_000_000) throw new Error("The sorting file is too large.");
    let json: unknown;
    try { json = JSON.parse(await file.text()); } catch { throw new Error("That file is not valid JSON."); }
    const { applied, skipped } = applySortedCategories(json);
    params = `sorted=${applied}&sortedSkipped=${skipped}`;
  } catch (e) {
    params = "sortError=" + encodeURIComponent((e as Error).message);
  }
  revalidatePath("/", "layout");
  redirect("/transactions?review=1&" + params + "#import-sorting");
}

export async function markInvoiceIssued(form: FormData) {
  const id = Number(str(form, "id"));
  const mark = str(form, "mark");
  const number = str(form, "number");
  if (!/^\d{6,20}$/.test(mark)) redirect(`/invoices/${id}?error=` + encodeURIComponent("The MARK is the long number timologio shows after issuing."));
  const issueDate = str(form, "issue_date");
  if (issueDate > athensDate()) redirect(`/invoices/${id}?error=` + encodeURIComponent("The issue date is in the future. Use the date timologio shows on the issued invoice.") + "#record-mark");
  if (str(form, "confirm") !== "1") redirect(`/invoices/${id}?error=` + encodeURIComponent("Tick the box to confirm the amounts match what you issued.") + "#record-mark");
  const other = getDb().prepare("SELECT period FROM invoices WHERE mark = ? AND id != ?").get(mark, id) as { period: string } | undefined;
  if (other) redirect(`/invoices/${id}?error=` + encodeURIComponent(`This MARK is already recorded on the ${other.period} invoice. Each invoice has its own MARK.`));
  // Only a draft can be issued: a repeated or stale submit must not undo "paid" or replace a recorded MARK.
  const issued = getDb()
    .prepare("UPDATE invoices SET status = 'issued', mark = ?, number = ?, issue_date = COALESCE(NULLIF(?, ''), issue_date), issued_at = datetime('now') WHERE id = ? AND status = 'draft'")
    .run(mark, number || null, issueDate, id);
  if (!issued.changes) redirect(`/invoices/${id}?error=` + encodeURIComponent("This invoice is no longer a draft. Reopen it as a draft first if the MARK was wrong."));
  matchInvoicePayments();
  revalidatePath("/", "layout");
  redirect(`/invoices/${id}`);
}

/** Undo "Mark as issued" when it was recorded by mistake. */
export async function reopenAsDraft(form: FormData) {
  const id = Number(str(form, "id"));
  reopenInvoice(id);
  revalidatePath("/", "layout");
  redirect(`/invoices/${id}`);
}

export async function updateDraftAmount(form: FormData) {
  const id = Number(str(form, "id"));
  try {
    updateDraft(id, { lineDescription: str(form, "line_description"), issueDate: str(form, "issue_date"), net: str(form, "net"), hours: str(form, "hours") });
  } catch (e) {
    redirect(`/invoices/${id}?error=` + encodeURIComponent((e as Error).message) + "#check-draft");
  }
  revalidatePath("/", "layout");
  redirect(`/invoices/${id}#check-draft`);
}

export async function addAuditItem(form: FormData) {
  const question = str(form, "question");
  if (!question) return;
  getDb().prepare("INSERT INTO audit_items (topic, question, context) VALUES (?, ?, ?)").run(str(form, "topic") || "other", question, str(form, "context") || null);
  revalidatePath("/", "layout");
}

/** Discard an open question. It leaves every list and the message to copy, and can be restored. */
export async function discardAuditItem(form: FormData) {
  const id = Number(str(form, "id"));
  getDb().prepare("UPDATE audit_items SET discarded_at = datetime('now') WHERE id = ? AND status != 'answered'").run(id);
  revalidatePath("/", "layout");
  redirect(`/audit?discarded=${id}#open-questions`);
}

export async function restoreAuditItem(form: FormData) {
  const id = Number(str(form, "id"));
  getDb().prepare("UPDATE audit_items SET discarded_at = NULL WHERE id = ?").run(id);
  revalidatePath("/", "layout");
  redirect(`/audit?focus=${id}#question-${id}`);
}

export async function answerAuditItem(form: FormData) {
  getDb()
    .prepare("UPDATE audit_items SET answer = ?, status = 'answered', answered_at = datetime('now') WHERE id = ?")
    .run(str(form, "answer"), Number(str(form, "id")));
  revalidatePath("/", "layout");
}

export async function markAuditSent() {
  getDb().prepare("UPDATE audit_items SET status = 'sent' WHERE status = 'open' AND discarded_at IS NULL").run();
  revalidatePath("/", "layout");
}

// ---------- Bank connections (Enable Banking) ----------

export async function startBankConnection(form: FormData) {
  const [bank, country] = str(form, "bank").split("|");
  const psuType = str(form, "psu_type") === "business" ? "business" : "personal";
  let url: string;
  try {
    const { startConnection } = await import("@/lib/banksync");
    url = await startConnection(bank, country, psuType);
  } catch (e) {
    redirect("/connect?error=" + encodeURIComponent((e as Error).message));
  }
  redirect(url!);
}

/** Fallback when the bank can't redirect to localhost: paste the URL you landed on. */
export async function pasteBankCallback(form: FormData) {
  let params: URLSearchParams;
  try {
    params = new URL(str(form, "url")).searchParams;
  } catch {
    redirect("/connect?error=" + encodeURIComponent("That doesn't look like a URL. Paste the whole address from the browser bar."));
  }
  const { finishCallback } = await import("@/lib/connect-callback");
  redirect(await finishCallback(params!));
}

export async function mapBankAccount(form: FormData) {
  getDb().prepare("UPDATE bank_accounts SET account_id = NULLIF(?, '') WHERE uid = ?").run(str(form, "account_id"), str(form, "uid"));
  revalidatePath("/connect");
}

export async function syncBanksNow() {
  let msg: string;
  try {
    const { syncAll, bankSyncSummary } = await import("@/lib/banksync");
    const result = bankSyncSummary(await syncAll());
    msg = (result.ok ? "ok=" : "error=") + encodeURIComponent(result.message);
  } catch (e) {
    msg = "error=" + encodeURIComponent((e as Error).message);
  }
  revalidatePath("/", "layout");
  redirect("/connect?" + msg);
}

export async function syncMyDataNow(form: FormData) {
  const from = str(form, "from") || `${new Date().getFullYear()}-01-01`;
  const to = new Date().toISOString().slice(0, 10);
  const db = getDb();
  let msg: string;
  try {
    const { syncMyData } = await import("@/lib/mydata");
    const r = await syncMyData(from, to);
    db.prepare("INSERT INTO mydata_sync (id, last_at, last_error) VALUES (1, datetime('now'), NULL) ON CONFLICT(id) DO UPDATE SET last_at = excluded.last_at, last_error = NULL").run();
    msg = "ok=" + encodeURIComponent(`Read ${r.received} document${r.received === 1 ? "" : "s"} billed to you and ${r.transmitted} you issued (${r.newDocs} new${r.marksFilled ? `, ${r.marksFilled} MARK filled in` : ""}).`);
  } catch (e) {
    db.prepare("INSERT INTO mydata_sync (id, last_error) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET last_error = excluded.last_error").run((e as Error).message);
    msg = "error=" + encodeURIComponent((e as Error).message);
  }
  revalidatePath("/", "layout");
  redirect("/aade?" + msg);
}

/** Give a name and business category to an ΑΦΜ that bills you. */
export async function nameVendor(form: FormData) {
  const afm = str(form, "afm");
  const name = str(form, "name") || null;
  const category = str(form, "category") || "other_business";
  const vatTreatment = str(form, "vat_treatment") || "review";
  if (!CATEGORY_BY_ID.get(category)) throw new Error("Unknown category");
  if (!["review", "deductible", "blocked"].includes(vatTreatment)) throw new Error("Unknown VAT treatment");
  getDb().prepare("INSERT INTO mydata_vendors (afm, name, category, vat_treatment) VALUES (?, ?, ?, ?) ON CONFLICT(afm) DO UPDATE SET name = excluded.name, category = excluded.category, vat_treatment = excluded.vat_treatment").run(afm, name, category, vatTreatment);
  revalidatePath("/", "layout");
}

/** Save all budget limits at once. Empty or 0 removes a category from the budget. */
export async function saveBudgets(form: FormData) {
  const db = getDb();
  const { parseAmount } = await import("@/lib/money");
  db.transaction(() => {
    for (const [key, raw] of form.entries()) {
      if (!key.startsWith("cap:")) continue;
      const category = key.slice(4);
      if (!CATEGORY_BY_ID.get(category)) continue;
      const cents = parseAmount(String(raw)) ?? 0;
      const every = Math.min(12, Math.max(1, Number(form.get(`every:${category}`)) || 1));
      if (cents <= 0) db.prepare("DELETE FROM budgets WHERE category = ?").run(category);
      else db.prepare("INSERT INTO budgets (category, monthly_cents, every_months) VALUES (?, ?, ?) ON CONFLICT(category) DO UPDATE SET monthly_cents = excluded.monthly_cents, every_months = excluded.every_months").run(category, cents, every);
    }
    // Keep at least one row so the defaults aren't re-seeded after you clear everything.
    if ((db.prepare("SELECT COUNT(*) n FROM budgets").get() as { n: number }).n === 0)
      db.prepare("INSERT INTO budgets (category, monthly_cents, every_months) VALUES ('other_personal', 1, 1)").run();
  })();
  revalidatePath("/", "layout");
  redirect("/budget?saved=1");
}

/** Local planning inputs only; this never files or changes anything at AADE. */
export async function updateTaxPlan(form: FormData) {
  const { parsePlan } = await import("@/lib/tax-plan");
  const { saveTaxPlan } = await import("@/lib/tax-metrics");
  let year: number;
  try {
    const plan = parsePlan(form);
    saveTaxPlan(plan);
    year = plan.year;
  } catch (error) {
    const rawYear = str(form, "year");
    const query = new URLSearchParams({ error: error instanceof Error ? error.message : "Could not save the tax plan." });
    if (/^\d{4}$/.test(rawYear)) query.set("y", rawYear);
    redirect(`/aade?${query}#year-end`);
  }
  revalidatePath("/");
  revalidatePath("/aade");
  redirect(`/aade?y=${year}&ok=Year-end+plan+saved#year-end`);
}

/** Form input a person can fix: shown on the page instead of the generic error screen. */
class InputError extends Error {}

export async function saveForecast(form: FormData) {
  const { savePreference } = await import("@/lib/preferences");
  const { FORECAST_DEFAULTS } = await import("@/lib/forecast");
  const { euroInput } = await import("@/lib/vat");
  const rawYear = str(form, "year");
  const year = Number(rawYear);
  try {
    if (!Number.isInteger(year) || year < 2020 || year > 2100) throw new InputError("Choose a year between 2020 and 2100.");
    const money = (key: string, optional = false) => {
      const raw = str(form, key);
      if (optional && !raw) return null;
      const v = euroInput(raw);
      if (v === null || v < 0) throw new InputError("Enter non-negative euro amounts, up to two decimals.");
      return v;
    };
    const age = Number(str(form, "age")), children = Number(str(form, "children")), advanceRate = Number(str(form, "advanceRate")), revenueVatRate = Number(str(form, "revenueVatRate"));
    if (![0, 6, 13, 24].includes(revenueVatRate)) throw new InputError("Choose a revenue VAT rate of 0, 6, 13 or 24%.");
    if (!Number.isInteger(age) || age < 18 || age > 110 || !Number.isInteger(children) || children < 0 || children > 20 || !Number.isFinite(advanceRate) || advanceRate < 0 || advanceRate > 100)
      throw new InputError("Check age (18 to 110), children (0 to 20) and the advance percentage (0 to 100).");
    savePreference(`forecast:${year}`,{...FORECAST_DEFAULTS,age,children,soleBusiness:str(form,'soleBusiness')==='1',profit:money('profit',true),minimum:money('minimum'),withheld:money('withheld',true),previousAdvance:money('previousAdvance'),advanceRate,firstYear:str(form,'firstYear')==='1',incomePaid:money('incomePaid'),vatPaid:money('vatPaid',true),openingCredit:money('openingCredit'),confirmedInput:money('confirmedInput',true),source:str(form,'source').slice(0,500),projectedGross:money('projectedGross',true),revenueVatRate,additionalCosts:money('additionalCosts'),salaryTaxable:money('salaryTaxable',true),salaryWithheld:money('salaryWithheld',true),salarySource:str(form,'salarySource').slice(0,500)});
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    const query = new URLSearchParams({ error: error.message });
    if (/^\d{4}$/.test(rawYear)) query.set("y", rawYear);
    redirect(`/aade?${query}#tax-forecast`);
  }
  revalidatePath("/", "layout");
  redirect(`/aade?y=${year}#tax-forecast`);
}

export async function saveAlertPreferences(form: FormData) {
  const { savePreference } = await import("@/lib/preferences");
  const { euroInput } = await import("@/lib/vat");
  const largeCents = euroInput(str(form, "largeAmount"));
  const quietStart = Number(str(form, "quietStart")), quietEnd = Number(str(form, "quietEnd"));
  const hour = (h: number) => Number.isInteger(h) && h >= 0 && h <= 23;
  if (largeCents === null || largeCents < 100) redirect("/alerts?error=" + encodeURIComponent("Set the large payment threshold to at least €1.00."));
  if (!hour(quietStart) || !hour(quietEnd)) redirect("/alerts?error=" + encodeURIComponent("Quiet hours must be whole hours from 0 to 23."));
  savePreference("alert-preferences", { budget: str(form, "budget") === "1", large: str(form, "large") === "1", invoices: str(form, "invoices") === "1", receipts: str(form, "receipts") === "1", banks: str(form, "banks") === "1", largeCents, quietStart, quietEnd });
  revalidatePath("/", "layout");
  redirect("/alerts?saved=1");
}
export async function dismissAlert(form:FormData){const key=str(form,'key');const {getAlerts}=await import('@/lib/alerts');if(getAlerts().some(a=>a.key===key))getDb().prepare('INSERT OR IGNORE INTO alert_dismissals(alert_key) VALUES (?)').run(key);revalidatePath('/','layout');}

export async function pairAndroid(_state:{token?:string;error?:string},form:FormData):Promise<{token?:string;error?:string}>{
 const {createMobileDevice}=await import('@/lib/mobile');const name=str(form,'name');if(!name||name.length>60)return {error:'Enter a phone name (up to 60 characters).'};
 const {token}=createMobileDevice(name);revalidatePath('/mobile');return {token};
}
export async function revokeAndroid(form:FormData){getDb().prepare("UPDATE mobile_devices SET revoked_at=datetime('now') WHERE id=?").run(str(form,'id'));revalidatePath('/mobile');}
