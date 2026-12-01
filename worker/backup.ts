import { databaseSnapshot, snapshotHash, type Snapshot } from "../lib/backup";
import { createHash, randomUUID } from "node:crypto";
import type { SqlDatabase } from "../lib/database";
export interface BackupStatus {
  key: string;
  createdAt: string;
  verifiedAt: string;
  sha256: string;
  documents: number;
  counts: Record<string, number>;
}
export interface RecoveryVerifier {
  verifySnapshot(
    snapshot: Snapshot,
    expectedHash: string,
  ): Promise<Record<string, number>>;
}
export async function createVerifiedBackup(
  db: SqlDatabase,
  files: R2Bucket,
  verifier: RecoveryVerifier,
): Promise<BackupStatus> {
  const snapshot = databaseSnapshot(db),
    prefix = `backups/${snapshot.createdAt.replace(/[:.]/g, "-")}-${randomUUID()}`;
  const receipts = snapshot.tables.find((t) => t.name === "receipts");
  let documents = 0;
  if (receipts) {
    const key = receipts.columns.indexOf("object_key"),
      sha = receipts.columns.indexOf("sha256");
    for (const row of receipts.rows) {
      const source = await files.get(String(row[key]));
      if (!source) throw new Error("A receipt original is missing.");
      const bytes = await source.arrayBuffer();
      if (
        createHash("sha256").update(new Uint8Array(bytes)).digest("hex") !==
        row[sha]
      )
        throw new Error("Receipt checksum mismatch.");
      const backupKey =
        prefix + "/documents/" + String(row[receipts.columns.indexOf("id")]);
      await files.put(backupKey, bytes, { httpMetadata: source.httpMetadata });
      const copy = await files.get(backupKey);
      if (
        !copy ||
        createHash("sha256")
          .update(new Uint8Array(await copy.arrayBuffer()))
          .digest("hex") !== row[sha]
      )
        throw new Error("Backed-up document checksum mismatch.");
      row[key] = backupKey;
      documents++;
    }
  }
  const sha256 = snapshotHash(snapshot),
    key = prefix + "/database.json";
  await files.put(key, JSON.stringify(snapshot), {
    httpMetadata: { contentType: "application/json" },
    customMetadata: { sha256 },
  });
  const stored = await files.get(key);
  if (!stored) throw new Error("Backup was not saved.");
  const reread = await stored.json<Snapshot>();
  if (snapshotHash(reread) !== sha256)
    throw new Error("Backup checksum mismatch.");
  const counts = await verifier.verifySnapshot(reread, sha256);
  return {
    key,
    createdAt: snapshot.createdAt,
    verifiedAt: new Date().toISOString(),
    sha256,
    documents,
    counts,
  };
}
