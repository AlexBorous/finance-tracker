"use client";

import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";

/** A GET filter form that applies itself as soon as a field changes (no Apply button to hunt for). */
export function AutoFilters({ children }: { children: React.ReactNode }) {
  return (
    <form method="get" className="tx-filters" role="search" onChange={(e) => {
      // Text search waits for Enter; the dropdowns apply at once.
      if ((e.target as HTMLElement).tagName !== "INPUT") e.currentTarget.requestSubmit();
    }}>
      {children}
    </form>
  );
}

function SavedMark() {
  const { pending } = useFormStatus();
  return <span className={`saved-mark${pending ? " busy" : ""}`} aria-live="polite">{pending ? "Saving…" : ""}</span>;
}

/**
 * Category chip: changing it saves right away. "Same for similar" also teaches a rule
 * for this merchant and applies it to the other rows from it that you haven't set by hand.
 */
export function CategoryPicker({ action, id, value, merchant, options }: {
  action: (form: FormData) => Promise<void>;
  id: number;
  value: string | null;
  merchant: string | null;
  options: { label: string; items: { id: string; label: string }[] }[];
}) {
  const form = useRef<HTMLFormElement>(null);
  const [similar, setSimilar] = useState(false);
  return (
    <form ref={form} action={action} className="cat-picker">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="similar" value={similar ? "1" : ""} />
      <select name="category" defaultValue={value ?? ""} aria-label="Category" className={value ? "" : "empty"} onChange={() => form.current?.requestSubmit()}>
        <option value="" disabled>Choose a category…</option>
        {options.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.items.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </optgroup>
        ))}
      </select>
      {merchant && (
        <label className="similar" title={`Also set every “${merchant}” transaction you haven't set by hand, and remember it for new ones`}>
          <input type="checkbox" checked={similar} onChange={(e) => setSimilar(e.target.checked)} /> all “{merchant}”
        </label>
      )}
      <SavedMark />
    </form>
  );
}
