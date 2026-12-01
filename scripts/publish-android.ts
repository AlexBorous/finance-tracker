/** Publish the verified private preview APK. R2 must already be enabled. */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { getDeployment } from "../lib/deployment";
const { accountId, profile, bucketName } = getDeployment();
const apk = path.resolve("android/app/build/outputs/apk/debug/app-debug.apk"),
  gradle = fs.readFileSync("android/app/build.gradle.kts", "utf8");
const version = gradle.match(/versionName = "([^"]+)"/)?.[1],
  versionCode = Number(gradle.match(/versionCode = (\d+)/)?.[1]);
if (!version || !versionCode) throw new Error("Android version is missing.");
const bytes = fs.readFileSync(apk),
  sha256 = createHash("sha256").update(bytes).digest("hex");
const sdk =
  process.env.ANDROID_HOME ?? path.join(os.homedir(), "Library/Android/sdk");
execFileSync(path.join(sdk, "build-tools/37.0.0/apksigner"), ["verify", apk], {
  stdio: "inherit",
  env: {
    ...process.env,
    JAVA_HOME:
      process.env.JAVA_HOME ??
      "/Applications/Android Studio.app/Contents/jbr/Contents/Home",
  },
});
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "finance-release-"));
try {
  const manifest = path.join(dir, "android.json");
  fs.writeFileSync(
    manifest,
    JSON.stringify({
      version,
      versionCode,
      sha256,
      size: bytes.length,
      publishedAt: new Date().toISOString(),
      preview: true,
    }),
  );
  const upload = (key: string, file: string, type: string) =>
    execFileSync(
      "pnpm",
      [
        "exec",
        "cf",
        "r2",
        "objects",
        "put",
        key,
        "--bucket-name",
        bucketName,
        "--content-type",
        type,
        "--file",
        file,
        ...(profile ? ["--profile", profile] : []),
      ],
      {
        stdio: "inherit",
        env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId },
      },
    );
  upload(
    "releases/finance.apk",
    apk,
    "application/vnd.android.package-archive",
  );
  upload("releases/android.json", manifest, "application/json");
  console.log(
    JSON.stringify({ version, versionCode, sha256, size: bytes.length }),
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
