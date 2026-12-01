/** Parser check against a myDATA-shaped response (pnpm tsx scripts/tests/mydata.test.ts). */
import assert from "node:assert/strict";
import { parseDocsXml } from "../../lib/mydata";

const xml = `<?xml version="1.0" encoding="utf-8"?>
<RequestedDoc xmlns="http://www.aade.gr/myDATA/invoice/v1.0" xmlns:icls="https://www.aade.gr/myDATA/incomeClassificaton/v1.0">
  <continuationToken><nextPartitionKey>P1</nextPartitionKey><nextRowKey>R1</nextRowKey></continuationToken>
  <invoicesDoc>
    <invoice>
      <uid>ABC</uid><mark>400000000000123</mark>
      <issuer><vatNumber>123456789</vatNumber><country>GR</country><branch>0</branch></issuer>
      <counterpart><vatNumber>012345678</vatNumber><country>GR</country><branch>0</branch></counterpart>
      <invoiceHeader><series>0</series><aa>23</aa><issueDate>2026-11-05</issueDate><invoiceType>2.1</invoiceType><currency>EUR</currency></invoiceHeader>
      <invoiceDetails><lineNumber>1</lineNumber><netValue>1300.00</netValue></invoiceDetails>
      <invoiceSummary><totalNetValue>1300.00</totalNetValue><totalVatAmount>312.00</totalVatAmount><totalWithheldAmount>260.00</totalWithheldAmount><totalGrossValue>1352.00</totalGrossValue></invoiceSummary>
    </invoice>
  </invoicesDoc>
  <cancelledInvoicesDoc><cancelledInvoice><invoiceMark>400000000000001</invoiceMark><cancellationMark>4</cancellationMark></cancelledInvoice></cancelledInvoicesDoc>
</RequestedDoc>`;

const r = parseDocsXml(xml, "transmitted");
assert.equal(r.docs.length, 1);
const d = r.docs[0];
assert.equal(d.mark, "400000000000123");
assert.equal(d.counterpartAfm, "012345678"); // leading zero kept
assert.equal(d.number, "23");
assert.equal(d.netCents, 130000);
assert.equal(d.vatCents, 31200);
assert.equal(d.withheldCents, 26000);
assert.equal(d.grossCents, 135200);
assert.deepEqual(r.cancelled, ["400000000000001"]);
assert.deepEqual(r.next, { nextPartitionKey: "P1", nextRowKey: "R1" });
assert.equal(parseDocsXml("<RequestedDoc/>", "received").docs.length, 0);
console.log("mydata parser: ok");
