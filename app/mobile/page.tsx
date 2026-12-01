import { fileStore } from "@/lib/file-store";
import { getDb } from "@/lib/db";
import { PageHeader } from "../ui";
import { Pairing } from "./pairing";
import { revokeAndroid } from "../actions";
import { SubmitButton } from "../feedback";
export default async function Mobile() {
  let release: { version?: string; sha256?: string } = {};
  if (process.env.FINANCE_HOSTING === "cloudflare") {
    const manifest = await fileStore().get("releases/android.json");
    if (manifest) release = await manifest.json();
  }
  const cloud = process.env.FINANCE_HOSTING === "cloudflare";
  const devices = getDb()
    .prepare(
      "SELECT id,name,created_at,last_seen_at,expires_at FROM mobile_devices WHERE revoked_at IS NULL ORDER BY created_at DESC",
    )
    .all() as {
    id: string;
    name: string;
    created_at: string;
    last_seen_at: string | null;
    expires_at: string | null;
  }[];
  return (
    <>
      <PageHeader
        title="Android app"
        description="Manage your private finance workspace from your phone."
      />
      {cloud ? (
        <>
          <section className="panel">
            <h2>Install or update Finance for Android</h2>
            <p>
              Version {release.version ?? "0.3.0"} includes cash planning,
              recurring bills, transaction edits and receipt capture.
            </p>
            <a className="button" href="/mobile/download">
              Download Android APK
            </a>
            <p>
              Open the download on your phone and allow installation from your
              browser when Android asks. To update, install the new APK over
              your current app. Keep the existing app installed to preserve your
              connection.
            </p>
            {release.sha256 && (
              <p className="tiny muted">SHA-256: {release.sha256}</p>
            )}
            <p className="tiny muted">
              Private preview build. Downloads require your owner sign-in.
            </p>
          </section>
          <p>
            Install Finance for Android and choose Sign in. Your browser will
            ask you to sign in as the workspace owner and approve the phone.
            Return to the app using the Open Finance button.
          </p>
          <p className="tiny muted">
            Phone access expires after 90 days. Phone access includes
            transaction edits, receipt uploads and cash planning. No bank
            credentials are stored on the phone.
          </p>
        </>
      ) : (
        <>
          <p>
            The Android app connects to your Cloudflare workspace. Manual
            pairing below is retained for the older local prototype.
          </p>
          <Pairing />
        </>
      )}
      <h2>Connected phones</h2>
      {devices.length === 0 ? (
        <p className="muted">No phone connected yet.</p>
      ) : (
        devices.map((d) => (
          <div className="alert-item" key={d.id}>
            <div>
              <b>{d.name}</b>
              <p>
                {d.last_seen_at
                  ? `Last connected ${d.last_seen_at} UTC`
                  : "Not connected yet"}
                {d.expires_at
                  ? ` · Access expires ${d.expires_at.slice(0, 10)}`
                  : ""}
              </p>
            </div>
            <form action={revokeAndroid}>
              <input name="id" value={d.id} type="hidden" />
              <SubmitButton pendingLabel="Revoking…">
                Revoke access
              </SubmitButton>
            </form>
          </div>
        ))
      )}
    </>
  );
}
