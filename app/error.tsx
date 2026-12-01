"use client";
import Link from "next/link";
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <section className="empty-state" role="alert"><h1>This page could not load</h1><p>Try loading it again. If it keeps failing, use another page and check the local app log.</p><div className="row"><button type="button" onClick={reset}>Try again</button><Link href="/">Back to overview</Link></div></section>;
}
