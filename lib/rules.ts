import { readLocalRules } from "./config-store";
import { CATEGORY_BY_ID, type Scope } from "./categories";

export interface Rule {
  id: string;
  /** Case-insensitive regex tested against the transaction description. */
  match: string;
  category: string;
  /** Only apply to these accounts (optional). */
  accounts?: string[];
  /** Only money in (>0) or out (<0). */
  direction?: "in" | "out";
  /** If true the transaction is still flagged for review (rule is a guess). */
  tentative?: boolean;
}

export interface Classification {
  scope: Scope;
  category: string | null;
  ruleId: string | null;
  needsReview: boolean;
}

/** Built-in rules: common vendors. Your own rules in config/rules.local.json run first. */
const DEFAULT_RULES: Rule[] = [
  { id: "own-transfer", match: "(transfer (to|from) .*(revolut|eurobank)|μεταφορά (σε|από) (λογαριασμό|ίδιο)|to pocket|from pocket|top-?up)", category: "internal_transfer", tentative: true },
  { id: "efka", match: "(e-?fka|εφκα|ε\\.φ\\.κ\\.α)", category: "efka", direction: "out" },
  { id: "aade", match: "(aade|ααδε|δοy|δ\\.ο\\.υ|taxisnet|ρυθμιση οφειλ)", category: "tax_payment", direction: "out" },
  { id: "cloud", match: "(aws|amazon web services|google cloud|gcp|cloudflare|vercel|netlify|digitalocean|hetzner|supabase|neon|render\\.com|fly\\.io)", category: "hosting", direction: "out" },
  { id: "software", match: "(github|figma|notion|linear|adobe|jetbrains|openai|anthropic|claude\\.ai|slack|google ?workspace|gsuite|1password|framer|webflow|apple\\.com/bill|microsoft)", category: "software", direction: "out", tentative: true },
  { id: "telecom", match: "(cosmote|vodafone|nova|wind|ote )", category: "telecom", direction: "out", tentative: true },
  { id: "bank-fees", match: "(συνδρομή|προμήθεια|commission|monthly fee|plan fee|έξοδα τήρησης)", category: "bank_fees", direction: "out", tentative: true },
  { id: "groceries", match: "(σκλαβενιτης|sklavenitis|ab vassilopoulos|βασιλοπουλος|lidl|my market|masoutis|μασουτης|kritikos|κρητικός|galaxias|γαλαξίας|bazaar|market in)", category: "groceries", direction: "out" },
  { id: "dining", match: "(efood|wolt|box\\.gr|restaurant|cafe|coffee|καφε|ταβερνα|souvlaki|everest|gregorys)", category: "dining", direction: "out" },
  { id: "transport", match: "(shell|bp |eko|avin|aegean oil|revoil|\\belin\\b|uber|freenow|free now|beat|oasa|οασα|athens metro|attiki odos|αττικη οδος|ktel|κτελ|aegean|sky express|ryanair)", category: "transport", direction: "out", tentative: true },
  { id: "utilities", match: "(δεη|dei|ppc|heron|protergia|elpedison|ευδαπ|eydap|εδεγ|zenith|fysiko aerio)", category: "utilities", direction: "out", tentative: true },
  { id: "entertainment", match: "(netflix|spotify|disney|youtube premium|hbo|steam|playstation)", category: "entertainment", direction: "out" },
  { id: "atm", match: "(atm|ανάληψη|αναληψη|cash withdrawal)", category: "cash", direction: "out" },
];

export function getRules(): Rule[] {
  return [...readLocalRules<Rule>(), ...DEFAULT_RULES];
}

/** Greek banks write capitals without accents (ΜΕΤΑΦΟΡΑ vs μεταφορά): compare accent-free. */
function fold(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function classify(
  tx: { description: string; amountCents: number; accountId: string },
  accountScope: "personal" | "business",
  rules: Rule[] = getRules(),
): Classification {
  for (const rule of rules) {
    if (rule.accounts && !rule.accounts.includes(tx.accountId)) continue;
    if (rule.direction === "in" && tx.amountCents <= 0) continue;
    if (rule.direction === "out" && tx.amountCents >= 0) continue;
    if (!new RegExp(fold(rule.match), "i").test(fold(tx.description))) continue;
    const cat = CATEGORY_BY_ID.get(rule.category);
    if (!cat) continue;
    // A business-looking vendor paid from a personal account may be a deductible expense: confirm it.
    // The reverse (personal spending on the business card) is normal for a sole trader and isn't flagged.
    const crossScope = cat.scope === "business" && accountScope === "personal";
    return {
      scope: cat.scope,
      category: cat.id,
      ruleId: rule.id,
      needsReview: Boolean(rule.tentative) || crossScope,
    };
  }
  return { scope: "unknown", category: null, ruleId: null, needsReview: true };
}
