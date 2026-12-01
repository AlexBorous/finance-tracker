import { getPreference } from "@/lib/preferences";
import { PageHeader } from "../ui";
import { SubmitButton } from "../feedback";
import type { BackupStatus } from "@/worker/backup";
export default async function Recovery({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; created?: string }>;
}) {
  const failure = getPreference<{ at?: string }>("backup-error", {});
  const s = getPreference<Partial<BackupStatus>>("backup-status", {}),
    q = await searchParams;
  return (
    <>
      <PageHeader
        title="Backup & recovery"
        description="Daily cloud snapshots, verified against a separate recovery database."
      />
      {failure.at && (
        <p role="alert">
          The backup attempt at {failure.at} failed. The previous verified
          snapshot is still selected. Retry below.
        </p>
      )}
      {q.error && <p role="alert">{q.error}</p>}
      {q.created && (
        <p role="status">Backup created and recovery check passed.</p>
      )}
      <section className="panel">
        <h2>Latest verified snapshot</h2>
        {s.verifiedAt ? (
          <>
            <p>
              Created {s.createdAt} · Restored and checked {s.verifiedAt}
            </p>
            <p>
              {s.documents} receipt originals copied and checked by SHA-256. All
              database tables restored with row counts and foreign-key checks.
            </p>
            <dl>
              {Object.entries(s.counts ?? {}).map(([name, count]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{count} rows</dd>
                </div>
              ))}
            </dl>
            <a className="button" href="/api/workspace/backup">
              Download database snapshot
            </a>
            <p className="tiny muted">SHA-256: {s.sha256}</p>
          </>
        ) : (
          <p>
            No verified snapshot yet. Create the first one below. Automatic
            backups run on the next hourly schedule, once per Athens day.
          </p>
        )}
        <form action="/api/workspace/backup" method="post">
          <SubmitButton pendingLabel="Creating and checking…">
            Create backup and test recovery
          </SubmitButton>
        </form>
        <p className="muted">
          Snapshots and independent copies of receipt files stay in private
          cloud storage. The database download references those private document
          copies; it is not a standalone document archive. Cloud secrets are
          managed separately and are excluded. Recovery checks never replace
          your live books.
        </p>
        <p>
          Replacing the live database requires the documented recovery
          procedure. Phone access must be revoked after a recovery.
        </p>
      </section>
    </>
  );
}
