import { getDb } from "./db";
import { createHash } from "node:crypto";
import { RequestError, boundedBody } from "./request-body";
import { fileStore } from "./file-store";
export const MAX_RECEIPT = 8 * 1024 * 1024;
export interface Receipt {
  id: string;
  transactionId: number | null;
  filename: string;
  contentType: string;
  size: number;
  sha256: string;
  objectKey: string;
  createdAt: string;
}
export function receipts(transactionId?: number) {
  return getDb()
    .prepare(
      `SELECT id,transaction_id AS transactionId,filename,content_type AS contentType,size,sha256,object_key AS objectKey,created_at AS createdAt FROM receipts ${transactionId === undefined ? "" : "WHERE transaction_id=?"} ORDER BY created_at DESC,id`,
    )
    .all(...(transactionId === undefined ? [] : [transactionId])) as Receipt[];
}
export function receiptType(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  if (
    Buffer.from(bytes.slice(0, 8)).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    )
  )
    return "image/png";
  if (Buffer.from(bytes.slice(0, 5)).toString() === "%PDF-")
    return "application/pdf";
  throw new RequestError("Choose a JPEG, PNG or PDF receipt.", 415);
}
export async function saveReceipt(request: Request) {
  const store = fileStore(),
    bytes = await boundedBody(request, MAX_RECEIPT);
  if (!bytes.length) throw new RequestError("Choose a receipt file.");
  const contentType = receiptType(bytes),
    url = new URL(request.url),
    rawTx = url.searchParams.get("transactionId");
  const tx = rawTx === null ? null : Number(rawTx);
  if (
    tx !== null &&
    (!Number.isSafeInteger(tx) ||
      tx < 1 ||
      !getDb().prepare("SELECT 1 FROM transactions WHERE id=?").get(tx))
  )
    throw new RequestError("Transaction not found.", 404);
  let filename: string;
  try {
    filename = decodeURIComponent(
      request.headers.get("x-file-name") ?? "Receipt",
    );
  } catch {
    throw new RequestError("Invalid filename.");
  }
  filename =
    filename.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 160) || "Receipt";
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const existing = receipts().find(
    (r) => r.sha256 === sha256 && r.transactionId === tx,
  );
  if (existing) return existing;
  const id = createHash("sha256")
      .update(sha256 + ":" + String(tx))
      .digest("hex"),
    objectKey = "receipts/" + id;
  // Immutable objects: retained while any backup may reference them.
  await store.put(objectKey, bytes, {
    httpMetadata: { contentType },
    customMetadata: { sha256 },
  });
  getDb()
    .prepare(
      "INSERT OR IGNORE INTO receipts(id,transaction_id,filename,content_type,size,sha256,object_key) VALUES (?,?,?,?,?,?,?)",
    )
    .run(id, tx, filename, contentType, bytes.length, sha256, objectKey);
  return receipts().find((r) => r.id === id)!;
}
export async function downloadReceipt(id: string) {
  const row = receipts().find((r) => r.id === id);
  if (!row) return new Response(null, { status: 404 });
  const object = await fileStore().get(row.objectKey);
  if (!object) return new Response(null, { status: 404 });
  return new Response(object.body, {
    headers: {
      "Content-Type": row.contentType,
      "Content-Length": String(row.size),
      "Content-Disposition": `attachment; filename="receipt.${row.contentType === "application/pdf" ? "pdf" : row.contentType === "image/png" ? "png" : "jpg"}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
