import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { Commissioner, Literata } from "next/font/google";
import { Suspense } from "react";
import { Navigation, WorkspaceBar } from "./navigation";
import "./globals.css";

// Both cover Greek properly (Commissioner is by a Greek type designer), so ΑΦΜ, ΕΦΚΑ and bank text render in one voice.
const sans = Commissioner({ subsets: ["latin", "greek"], variable: "--font-sans", display: "swap" });
const serif = Literata({ subsets: ["latin", "greek"], style: ["normal", "italic"], variable: "--font-serif", display: "swap" });

export const metadata: Metadata = { title: "Finance Tracker" };
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const db = getDb();
  const review = (db.prepare("SELECT COUNT(*) n FROM transactions WHERE needs_review = 1").get() as { n: number }).n;
  const audit = (db.prepare("SELECT COUNT(*) n FROM audit_items WHERE status != 'answered' AND discarded_at IS NULL").get() as { n: number }).n;
  const drafts = (db.prepare("SELECT COUNT(*) n FROM invoices WHERE status = 'draft'").get() as { n: number }).n;
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${serif.variable}`}>
      <head><script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem('finance-appearance');document.documentElement.dataset.theme=t==='light'||t==='dark'?t:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch(e){}})()` }} /></head>
      <body>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <div className="shell">
          <nav className="side" aria-label="Main navigation">
            <Link href="/" className="brand" aria-label="Finance overview">Finance<span aria-hidden="true">.</span></Link>
            <Suspense fallback={<Link href="/">Overview</Link>}><Navigation counts={{ review, audit, drafts }} /></Suspense>
            <div className="nav-foot"><span className="local-indicator" aria-hidden="true" />Private workspace<br /><span>Your personal finance records</span>{process.env.FINANCE_HOSTING === "cloudflare" && <><br /><a href="/cdn-cgi/access/logout">Sign out</a></>}</div>
          </nav>
          <div className="workspace">
            <Suspense><WorkspaceBar /></Suspense>
            <main id="main-content" tabIndex={-1}>{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
