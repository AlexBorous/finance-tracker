"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { DESTINATIONS, MAIN_NAV, isSettingsPath } from "@/lib/navigation";

const NAV_ICONS: Record<string, string> = { "/": "overview", "/transactions": "transactions", "/invoices": "invoices", "/aade": "tax", "/audit": "accountant", "/planning": "budget", "/settings": "settings" };

type Counts = { review: number; audit: number; drafts: number };

export function Navigation({ counts }: { counts: Counts }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { setExpanded(false); }, [pathname, params]);
  const items = [...MAIN_NAV, "/settings"].map((href) => DESTINATIONS.find((d) => d.href === href)!);
  return <>
    <button type="button" className="nav-toggle" aria-expanded={expanded} aria-controls="workspace-navigation" onClick={() => setExpanded(!expanded)}><Icon name="menu" /><span>Menu</span></button>
    <div id="workspace-navigation" className="nav-destinations" data-expanded={expanded}>
      {items.map((item) => {
        const active = item.href === "/" ? pathname === "/" : item.href === "/settings" ? isSettingsPath(pathname) : pathname === item.href || pathname.startsWith(`${item.href}/`);
        const count = item.href === "/transactions" ? counts.review : item.href === "/audit" ? counts.audit : item.href === "/invoices" ? counts.drafts : 0;
        return <Link key={item.href} href={item.href} className={item.href === "/settings" ? "nav-settings" : undefined} aria-current={active ? "page" : undefined}>
          <Icon name={NAV_ICONS[item.href]} /><span className="nav-label">{item.label}</span>{count > 0 && <span className="count" aria-label={`${count} needing attention`}>{count}</span>}
        </Link>;
      })}
    </div>
  </>;
}

export function WorkspaceBar() {
  const pathname = usePathname();
  const params = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const destination = DESTINATIONS.find((d) => d.href === (pathname === "/transactions" && params.get("review") === "1" ? "/transactions?review=1" : pathname));
  const label = pathname.startsWith("/invoices/") ? "Invoice details" : pathname === "/search" ? "Search" : destination?.label ?? "Finance";
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, button, [contenteditable="true"]')) return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);
  return <header className="workspace-bar no-print">
    <div className="workspace-location"><Link href="/">Finance</Link><span aria-hidden="true">/</span>{pathname !== "/settings" && isSettingsPath(pathname) && <><Link href="/settings">Settings</Link><span aria-hidden="true">/</span></>}<span>{label}</span></div>
    <form action="/search" role="search" className="global-search">
      <label htmlFor="global-search" className="sr-only">Search all finance records</label>
      <Icon name="search" /><input ref={input} id="global-search" name="q" type="search" placeholder="Search records, invoices, questions…" key={pathname + params.toString()} defaultValue={pathname === "/search" ? params.get("q") ?? "" : ""} />
      <kbd aria-hidden="true">/</kbd><button type="submit">Search</button>
    </form>
    <ThemeToggle />
  </header>;
}

function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      let saved: string | null = null;
      try { saved = localStorage.getItem("finance-appearance"); } catch {}
      const next = saved === "dark" || (saved !== "light" && media.matches);
      setDark(next);
      document.documentElement.dataset.theme = next ? "dark" : "light";
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);
  return <button type="button" className="theme-toggle" aria-label={`Use ${dark ? "light" : "dark"} appearance`} title={`Use ${dark ? "light" : "dark"} appearance`} onClick={() => {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try { localStorage.setItem("finance-appearance", next ? "dark" : "light"); } catch {}
  }}><Icon name={dark ? "sun" : "moon"} /></button>;
}
