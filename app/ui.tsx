import Link from "next/link";

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: React.ReactNode }) {
  return <header className="page-header"><div><h1>{title}</h1><p className="sub">{description}</p></div>{actions && <div className="page-actions no-print">{actions}</div>}</header>;
}

export function SectionLinks({ links }: { links: { href: string; label: string }[] }) {
  return <nav className="section-links no-print" aria-label="On this page">{links.map((link) => <a key={link.href} href={link.href}>{link.label}</a>)}</nav>;
}

export function EmptyState({ title, description, href, action }: { title: string; description: string; href?: string; action?: string }) {
  return <div className="empty-state"><h2>{title}</h2><p>{description}</p>{href && action && <Link className="button-link" href={href}>{action}</Link>}</div>;
}
