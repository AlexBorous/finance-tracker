/** Readable descriptions and merchant keys (pnpm tsx scripts/tests/merchant.test.ts). */
import assert from "node:assert/strict";
import { merchantKey, prettyDescription } from "../../lib/merchant";

assert.deepEqual(prettyDescription("SKROUTZ  ATHIN GR"), { title: "Skroutz Athin", detail: null });
assert.equal(prettyDescription("Μπιλιαας · To DIMITRIOS S · DIMITRIOS STAVROGIANNIS").title, "Μπιλιαας");
assert.equal(prettyDescription("ΜΙΣΘΩΜΑ").title, "Μισθωμα");
assert.equal(merchantKey("SKROUTZ  ATHIN GR"), "SKROUTZ");
assert.equal(merchantKey("PAYPAL * 40293 GR"), null); // digits only after PayPal: too vague to generalise
assert.equal(merchantKey("Wolt*Wolt*Athens"), "Wolt");
assert.equal(merchantKey("To Maria P · Maria Papadopoulou"), null);
assert.equal(merchantKey("www.epiplonet.com*Chalkideon"), "epiplonet.com");
assert.equal(merchantKey("Μίσθωμα"), "Μίσθωμα");
console.log("merchant: ok");
