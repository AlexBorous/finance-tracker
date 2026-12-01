"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

export function SubmitButton({ children, pendingLabel = "Saving…", className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return <button {...props} type="submit" disabled={pending || props.disabled} aria-busy={pending} className={className}>
    <span className="submit-label">{pending ? pendingLabel : children}</span>
    <span className="pending-dots" aria-hidden="true" data-pending={pending}><i /><i /><i /></span>
  </button>;
}

export function CopyButton({ text, label = "Copy message" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return <div className="row"><button type="button" onClick={async () => {
    try { await navigator.clipboard.writeText(text); setState("copied"); }
    catch { setState("failed"); }
  }}>{state === "copied" ? "Copied ✓" : label}</button><span role="status" className="tiny muted">{state === "copied" ? "Ready to paste. Nothing was sent." : state === "failed" ? "Select the text below and copy it manually." : ""}</span></div>;
}
