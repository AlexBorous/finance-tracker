/** Task vocabulary shared by navigation and search. No financial data is exposed here. */
export const DESTINATIONS = [
  {href:'/planning',label:'Cash plan',description:'Reserves, recurring payments and bank freshness',group:'Daily',keywords:'cash reserves subscriptions recurring bills balances'},
  {href:'/receipts',label:'Receipt inbox',description:'Capture and attach supporting documents',group:'Books & tax',keywords:'receipts photos pdf documents αποδείξεις'},
  {href:'/recovery',label:'Backup & recovery',description:'Verified snapshots and recovery checks',group:'Your data',keywords:'backup restore recovery documents'},
  { href: "/alerts", label: "Alerts", description: "Spending notifications and follow-ups", group: "Daily", keywords: "alerts notifications spending budget ειδοποιήσεις" },
  { href: "/mobile", label: "Android app", description: "Pair and manage your phone", group: "Your data", keywords: "android apk phone mobile κινητό" },
  { href: "/", label: "Overview", description: "Your money and what needs attention", group: "Daily", keywords: "home dashboard cash income spending αρχική έσοδα έξοδα" },
  { href: "/transactions?review=1", label: "Review", description: "Sort purchases and confirm categories", group: "Daily", keywords: "review uncategorised unknown categorisation έλεγχος κατηγορίες" },
  { href: "/transactions", label: "Transactions", description: "Find a payment, shop or bank movement", group: "Daily", keywords: "payments spending expenses search bank κινήσεις συναλλαγές πληρωμές" },
  { href: "/invoices", label: "Invoices", description: "Prepare invoices and track client payments", group: "Books & tax", keywords: "invoice timologio draft mark clients unpaid overdue τιμολόγια πελάτες" },
  { href: "/aade", label: "Tax & receipts", description: "Receipts target, VAT and myDATA documents", group: "Books & tax", keywords: "aade tax taxes mydata vat year end receipts penalty fee expenses εφορία αποδείξεις φόρος φπα ααδε" },
  { href: "/budget", label: "Spending limits", description: "Plan monthly expenses and savings", group: "Daily", keywords: "budget limits rent monthly savings προϋπολογισμός όρια" },
  { href: "/audit", label: "Accountant", description: "Open questions, answers and a message to copy", group: "Books & tax", keywords: "accountant audit questions answers λογιστής ερωτήσεις" },
  { href: "/connect", label: "Bank connections", description: "Sync accounts and renew bank access", group: "Your data", keywords: "banks eurobank revolut sync connect balance τράπεζες σύνδεση συγχρονισμός" },
  { href: "/settings", label: "Settings", description: "Bank connections, imports, backups, alerts and spending limits", group: "Your data", keywords: "settings tools more preferences ρυθμίσεις" },
  { href: "/import", label: "Import statements", description: "Add transactions from a CSV file", group: "Your data", keywords: "upload csv import statement file εισαγωγή αρχείο" },
] as const;
export const NAV_GROUPS = ["Daily", "Books & tax", "Your data"] as const;

/** The six everyday destinations in the side menu, in order. Everything else lives on the Settings page. */
export const MAIN_NAV = ["/", "/transactions", "/invoices", "/aade", "/audit", "/planning"] as const;
export const SETTINGS_SECTIONS = [
  { label: "Spending", paths: ["/budget", "/alerts"] },
  { label: "Documents", paths: ["/receipts", "/import"] },
  { label: "Connections & data", paths: ["/connect", "/recovery", "/mobile"] },
] as const;
const SETTINGS_PATHS: readonly string[] = ["/settings", ...SETTINGS_SECTIONS.flatMap((s) => s.paths)];
export const isSettingsPath = (pathname: string) => SETTINGS_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
