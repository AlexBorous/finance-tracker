import Link from "next/link";
import { DESTINATIONS, SETTINGS_SECTIONS } from "@/lib/navigation";
import { PageHeader } from "../ui";
import { Icon } from "../icons";

const ICONS: Record<string, string> = { "/budget": "budget", "/alerts": "alerts", "/receipts": "invoices", "/import": "import", "/connect": "bank", "/recovery": "import", "/mobile": "mobile" };

export default function Settings() {
  return <>
    <PageHeader title="Settings" description="Bank connections, imports, backups and the tools you use now and then." />
    {SETTINGS_SECTIONS.map((section) => <section key={section.label} className="settings-section" aria-labelledby={`settings-${section.label}`}>
      <h2 id={`settings-${section.label}`}>{section.label}</h2>
      {section.paths.map((href) => {
        const d = DESTINATIONS.find((item) => item.href === href)!;
        return <Link key={href} href={href} className="settings-row"><Icon name={ICONS[href]} /><span><b>{d.label}</b><small>{d.description}</small></span><Icon name="arrow" /></Link>;
      })}
    </section>)}
  </>;
}
