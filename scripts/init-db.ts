/**
 * Creates the database and syncs accounts + clients from config/*.json.
 * Safe to re-run whenever you edit the config.
 */
import { getDb } from "../lib/db";
import { getAccountsConfig, getClientsConfig } from "../lib/config";
import { parseClientsConfig, syncClients } from "../lib/clients";

const db = getDb();

const upsertAccount = db.prepare(`
  INSERT INTO accounts (id, name, institution, scope, currency, iban) VALUES (@id, @name, @institution, @scope, @currency, @iban)
  ON CONFLICT(id) DO UPDATE SET name=excluded.name, institution=excluded.institution, scope=excluded.scope,
    currency=excluded.currency, iban=excluded.iban
`);
/** The open questions we already know only the accountant can settle. Added once. */
const STARTER_AUDIT = [
  {
    topic: "einvoicing",
    question: "Εκδίδω τα τιμολόγιά μου μόνο μέσω timologio της ΑΑΔΕ. Ποιες υποχρεώσεις και προθεσμίες ισχύουν για την ηλεκτρονική τιμολόγηση B2B; Χρειάζεται κάποια δήλωση;",
    context: "Χρειάζεται επιβεβαίωση των υποχρεώσεων για επιχειρήσεις που χρησιμοποιούν αποκλειστικά το timologio.",
  },
  {
    topic: "income-tax",
    question: "Πρέπει και οι δύο πελάτες μου να παρακρατούν φόρο 20% στα τιμολόγιά μου; Πρέπει να αναγράφεται η παρακράτηση στο τιμολόγιο;",
    context: "Η εφαρμογή υπολογίζει παρακράτηση 20% για καθαρή αμοιβή άνω των 300 €. Αναμενόμενη είσπραξη: καθαρή αξία + ΦΠΑ 24% − παρακράτηση 20% επί της καθαρής αξίας.",
  },
  {
    topic: "vat",
    question: "Υποβάλλω μηνιαίες ή τριμηνιαίες δηλώσεις ΦΠΑ; Σε ποιες δαπάνες δικαιούμαι έκπτωση ΦΠΑ (τηλέφωνο, υπολογιστής, συνεργατικός χώρος εργασίας, αυτοκίνητο);",
    context: "Χρειάζεται επιβεβαίωση της φορολογικής περιόδου και της επιλεξιμότητας των εισροών για σωστή εκτίμηση ΦΠΑ.",
  },
  {
    topic: "efka",
    question: "Σε ποια ασφαλιστική κατηγορία ΕΦΚΑ ανήκω και ποιο είναι το μηνιαίο ποσό; Πώς καταχωρίζονται φορολογικά οι εισφορές, στο Ε3 ή στο Ε1;",
    context: "Η πληροφορία χρειάζεται για τον προγραμματισμό των μηνιαίων πληρωμών και τον ετήσιο φορολογικό έλεγχο.",
  },
  {
    topic: "categorisation",
    question: "Ποιες δαπάνες που πληρώνω από προσωπικούς λογαριασμούς Revolut ή Eurobank μπορούν να αναγνωριστούν ως επαγγελματικές, εφόσον υπάρχει τιμολόγιο στο ΑΦΜ μου;",
    context: "Η εφαρμογή επισημαίνει πιθανές επαγγελματικές δαπάνες σε προσωπικούς λογαριασμούς για έλεγχο πριν από την οριστική καταχώριση.",
  },
];

db.transaction(() => {
  for (const a of getAccountsConfig()) upsertAccount.run({ iban: null, ...a });
  syncClients(parseClientsConfig(getClientsConfig()));
  const count = (db.prepare("SELECT COUNT(*) n FROM audit_items").get() as { n: number }).n;
  if (count === 0) {
    const ins = db.prepare("INSERT INTO audit_items (topic, question, context) VALUES (@topic, @question, @context)");
    for (const q of STARTER_AUDIT) ins.run(q);
  }
})();

const n = (t: string) => (db.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n;
console.log(`Database ready: ${n("accounts")} accounts, ${n("clients")} clients, ${n("transactions")} transactions, ${n("audit_items")} audit items.`);
