import { readConfig } from "./config-store";

export interface Settings {
  owner: { name: string; name_latin?: string; afm: string; doy: string; profession: string; address: string; iban_for_invoices: string; greeting_name?: string };
  vat_period: "monthly" | "quarterly";
  invoice_series: string;
}

export const getSettings = () => readConfig<Settings>("settings");

export interface AccountConfig { id: string; name: string; institution: string; scope: "personal" | "business"; currency: string; iban?: string }
export const getAccountsConfig = () => readConfig<AccountConfig[]>("accounts");

export interface ClientConfig {
  id: string; name: string; afm: string; doy?: string; address?: string; email?: string; line_description: string;
  monthly_net: number; vat_rate?: number; withholding_rate?: number; issue_day?: number; payment_terms_days?: number; active?: boolean;
  item_code?: string;
  /** Παρατηρήσεις line; {period_gen} → "Οκτωβρίου 2026", {period} → "Οκτώβριος 2026". */
  remarks_template?: string;
  withholding_label?: string;
  /** Invoice for month M is issued in month M+1 on issue_day. */
  bill_in_arrears?: boolean;
  /** Draft starts from the last invoice's amount instead of monthly_net. */
  amount_varies?: boolean;
  /** Agreed net per billed month, {"2026-11": 8300}. Wins over monthly_net and amount_varies for those months. */
  net_schedule?: Record<string, number>;
  /** Billed by the hour (€ net per hour): the draft asks for hours and computes the net. */
  hourly_rate?: number;
}
export const getClientsConfig = () => readConfig<ClientConfig[]>("clients");
