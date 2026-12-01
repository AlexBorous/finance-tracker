/**
 * Categories for a Greek freelancer (simplified books / απλογραφικά).
 * `e3` is a hint for the accountant, not a filing. Confirm the mapping once via the audit queue.
 */
export type Scope = "personal" | "business" | "transfer" | "unknown";

export interface Category {
  id: string;
  label: string;
  scope: Exclude<Scope, "unknown">;
  kind: "income" | "expense" | "neutral";
  e3?: string;
}

export const CATEGORIES: Category[] = [
  // Business income
  { id: "client_income", label: "Client income (invoiced)", scope: "business", kind: "income", e3: "Έσοδα παροχής υπηρεσιών" },
  { id: "other_business_income", label: "Other business income", scope: "business", kind: "income" },
  // Business expenses
  { id: "software", label: "Software & subscriptions", scope: "business", kind: "expense", e3: "Λοιπές δαπάνες" },
  { id: "hosting", label: "Hosting & cloud", scope: "business", kind: "expense", e3: "Λοιπές δαπάνες" },
  { id: "hardware", label: "Hardware & equipment", scope: "business", kind: "expense", e3: "Αγορές παγίων" },
  { id: "vehicle_lease", label: "Business car lease", scope: "business", kind: "expense", e3: "Μισθώματα οχημάτων" },
  { id: "vehicle_running", label: "Business car fuel & running costs", scope: "business", kind: "expense", e3: "Έξοδα κίνησης οχημάτων" },
  { id: "telecom", label: "Phone & internet", scope: "business", kind: "expense", e3: "Παροχές τρίτων" },
  { id: "office", label: "Office / rent / coworking", scope: "business", kind: "expense", e3: "Ενοίκια" },
  { id: "travel", label: "Business travel", scope: "business", kind: "expense", e3: "Έξοδα ταξιδίων" },
  { id: "professional_fees", label: "Accountant & professional fees", scope: "business", kind: "expense", e3: "Αμοιβές τρίτων" },
  { id: "efka", label: "ΕΦΚΑ contributions", scope: "business", kind: "expense", e3: "Εισφορές ΕΦΚΑ" },
  { id: "tax_payment", label: "Tax payments (VAT, income tax, τέλος)", scope: "business", kind: "neutral" },
  { id: "bank_fees", label: "Bank fees", scope: "business", kind: "expense", e3: "Χρηματοοικονομικά έξοδα" },
  { id: "other_business", label: "Other business expense", scope: "business", kind: "expense", e3: "Λοιπές δαπάνες" },
  // Personal
  { id: "groceries", label: "Groceries", scope: "personal", kind: "expense" },
  { id: "dining", label: "Eating out", scope: "personal", kind: "expense" },
  { id: "transport", label: "Transport & fuel", scope: "personal", kind: "expense" },
  { id: "housing", label: "Rent / housing", scope: "personal", kind: "expense" },
  { id: "utilities", label: "Utilities", scope: "personal", kind: "expense" },
  { id: "health", label: "Health", scope: "personal", kind: "expense" },
  { id: "shopping", label: "Shopping", scope: "personal", kind: "expense" },
  { id: "entertainment", label: "Entertainment & subscriptions", scope: "personal", kind: "expense" },
  { id: "cash", label: "Cash withdrawal", scope: "personal", kind: "expense" },
  { id: "holidays", label: "Holidays & trips", scope: "personal", kind: "expense" },
  { id: "betting", label: "Betting (stakes & winnings)", scope: "personal", kind: "expense" },
  { id: "personal_fees", label: "Personal bank & plan fees", scope: "personal", kind: "expense" },
  { id: "personal_income", label: "Personal income / refunds", scope: "personal", kind: "income" },
  { id: "other_personal", label: "Other personal", scope: "personal", kind: "expense" },
  // Between your own accounts — excluded from totals
  { id: "internal_transfer", label: "Transfer between my accounts", scope: "transfer", kind: "neutral" },
  { id: "savings_investments", label: "Savings / investments (Revolut vaults, investment account)", scope: "transfer", kind: "neutral" },
];

export const CATEGORY_BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));
