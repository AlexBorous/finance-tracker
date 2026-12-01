import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = fs.mkdtempSync(
  path.join(os.tmpdir(), "finance-mobile-features-test-"),
);
process.env.FINANCE_DB = path.join(dir, "test.db");
const { getDb } = await import("../../lib/db");
const db = getDb();
const { workspaceContext } = await import("../../worker/context");
const { createMobileDevice } = await import("../../lib/mobile");
const { POST: upload, GET: list } = await import(
  "../../app/api/mobile/receipts/route"
);
const { POST: save } = await import("../../app/api/mobile/planning/route");
const files = new Map<string, Uint8Array>();
// Minimal storage fake for boundary tests; real R2 behavior is covered by Miniflare integration.
const store = {
  put: async (key: string, bytes: Uint8Array) => {
    files.set(key, bytes);
  },
  get: async (key: string) =>
    files.has(key) ? { body: files.get(key) } : null,
};
try {
  db.prepare(
    "INSERT INTO accounts(id,name,institution,scope) VALUES ('a','A','other','personal')",
  ).run();
  db.prepare(
    "INSERT INTO transactions(account_id,date,description,amount_cents,source,source_hash) VALUES ('a','2026-11-01','Receipt transaction',-100,'test','test')",
  ).run();
  const { token } = createMobileDevice("Test"),
    auth = { Authorization: "Bearer " + token };
  assert.equal(
    (
      await upload(
        new Request("https://finance.test/api/mobile/receipts", {
          method: "POST",
          body: "%PDF-1.7",
        }),
      )
    ).status,
    401,
  );
  await workspaceContext.run(
    { db, files: store as unknown as R2Bucket },
    async () => {
      assert.equal(
        (
          await upload(
            new Request("https://finance.test/api/mobile/receipts", {
              method: "POST",
              headers: {
                ...auth,
                "content-length": String(8 * 1024 * 1024 + 1),
              },
              body: "x",
            }),
          )
        ).status,
        413,
      );
      assert.equal(
        (
          await upload(
            new Request("https://finance.test/api/mobile/receipts", {
              method: "POST",
              headers: auth,
              body: "<html>not a receipt</html>",
            }),
          )
        ).status,
        415,
      );
      assert.equal(
        (
          await upload(
            new Request(
              "https://finance.test/api/mobile/receipts?transactionId=999",
              { method: "POST", headers: auth, body: "%PDF-1.7" },
            ),
          )
        ).status,
        404,
      );
      const response = await upload(
        new Request(
          "https://finance.test/api/mobile/receipts?transactionId=1",
          {
            method: "POST",
            headers: {
              ...auth,
              "X-File-Name": encodeURIComponent("απόδειξη.pdf"),
            },
            body: "%PDF-1.7\nOriginal",
          },
        ),
      );
      assert.equal(response.status, 201);
      const page = (await (
        await list(
          new Request(
            "https://finance.test/api/mobile/receipts?transactionId=1",
            { headers: auth },
          ),
        )
      ).json()) as { receipts: { transactionId: number; filename: string }[] };
      assert.equal(page.receipts.length, 1);
      assert.equal(page.receipts[0].filename, "απόδειξη.pdf");
      assert.equal(page.receipts[0].transactionId, 1);
      assert.equal(files.size, 1);
      const retry = await upload(
        new Request(
          "https://finance.test/api/mobile/receipts?transactionId=1",
          { method: "POST", headers: auth, body: "%PDF-1.7\nOriginal" },
        ),
      );
      assert.equal(retry.status, 201);
      assert.equal(
        files.size,
        1,
        "Upload retry must not duplicate the receipt",
      );
    },
  );
  const post = (body: unknown) =>
    save(
      new Request("https://finance.test/api/mobile/planning", {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  assert.equal(
    (
      await post({
        kind: "cash",
        taxReserveCents: null,
        bufferCents: 0,
        note: "Unknown is preserved",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await post({
        kind: "cash",
        taxReserveCents: 1.5,
        bufferCents: 0,
        note: "",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await post({
        kind: "recurring",
        id: "new",
        accountId: "a",
        merchant: "Vendor",
        name: "Vendor",
        amountCents: 1000,
        nextDue: "2026-02-31",
        intervalMonths: 1,
      })
    ).status,
    400,
  );
  console.log(
    "Native feature boundaries: auth, bounded upload, file signatures, Unicode names, linked receipts and validated planning writes: ok",
  );
} finally {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
