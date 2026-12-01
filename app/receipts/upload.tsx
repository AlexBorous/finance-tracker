"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
export function ReceiptUpload() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const ref = useRef<HTMLInputElement>(null),
    router = useRouter();
  return (
    <form
      className="form-stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const file = ref.current?.files?.[0];
        if (!file) return;
        setError("");
        if (file.size > 8 * 1024 * 1024) {
          setError("Choose a file up to 8 MB.");
          return;
        }
        setBusy(true);
        try {
          const r = await fetch("/api/receipts", {
            method: "POST",
            headers: {
              "Content-Type": file.type || "application/octet-stream",
              "X-File-Name": encodeURIComponent(file.name),
            },
            body: file,
          });
          if (!r.ok) {
            const body = (await r.json()) as { error?: string };
            throw new Error(body.error || "Upload failed.");
          }
          if (ref.current) ref.current.value = "";
          router.refresh();
        } catch (e) {
          setError(
            e instanceof Error ? e.message : "Upload failed. Try again.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Receipt photo or PDF
        <input
          ref={ref}
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          required
          disabled={busy}
        />
      </label>
      <button disabled={busy}>{busy ? "Uploading…" : "Upload receipt"}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
