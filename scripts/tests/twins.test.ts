/** Identical transactions without entry_reference (Eurobank) must all be kept, and stay stable across syncs. */
import assert from "node:assert/strict";
import { ingestApiTransaction } from "../../lib/banksync";
import { getDb } from "../../lib/db";
import type { EbTransaction } from "../../lib/enablebanking";

const db = getDb();
db.prepare("INSERT OR IGNORE INTO accounts (id,name,institution,scope) VALUES ('eb-p','Eurobank personal','eurobank','personal')").run();
const coffee: EbTransaction = { entry_reference: null, transaction_amount: { amount: "3.50", currency: "EUR" }, credit_debit_indicator: "DBIT", status: "BOOK", booking_date: "2026-11-05", remittance_information: ["CAFE"] };
const fetchOnce = () => { const seen = new Map<string, number>(); return [coffee, coffee, coffee].map((t) => ingestApiTransaction("eb-p", "U", "personal", t, undefined, seen)); };
assert.deepEqual(fetchOnce(), ["inserted", "inserted", "inserted"], "three identical coffees are three rows");
assert.deepEqual(fetchOnce(), ["duplicate", "duplicate", "duplicate"], "re-sync adds nothing");
assert.equal((db.prepare("SELECT COUNT(*) n FROM transactions WHERE account_id='eb-p'").get() as { n: number }).n, 3);
console.log("TWINS TEST PASSED");
