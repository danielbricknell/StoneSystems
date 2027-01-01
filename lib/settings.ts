// Admin-editable business settings, stored in the app_settings table.
//
// Every value the business might want to change lives here with a sensible
// default, so behaviour can change from Settings without a code change.
// A missing or invalid row falls back to the default. Server-only.

import { parseAddresses } from "./email-rules";
import { NO_TERMS, readTerms, sameTerms, termsChoices, type TermsEnd } from "./payment-terms";
import { prisma } from "./prisma";
import { readBilling, type JobBilling } from "./recurring-billing";

// The phrase an admin must type to delete all inventory. A safety mechanism,
// not a business value, so it stays in code.
export const DELETE_INVENTORY_PHRASE = "DELETE ALL INVENTORY";

// QuickBooks Online item types the app knows how to import. Group, Bundle and
// Category items aren't sellable lines, so they're never offered.
export const QBO_ITEM_TYPES = [
  { value: "Inventory", label: "Inventory (tracked stock)" },
  { value: "NonInventory", label: "Non-inventory (products not tracked)" },
  { value: "Service", label: "Service (labour, call-outs)" },
  { value: "Group", label: "Bundle (several items sold together)" },
] as const;

export type QboItemType = (typeof QBO_ITEM_TYPES)[number]["value"];

const ITEM_TYPE_VALUES: readonly string[] = QBO_ITEM_TYPES.map((t) => t.value);

type Definition<T> = {
  default: T;
  // Returns the parsed value, or null if `raw` isn't valid.
  parse: (raw: unknown) => T | null;
};

function nonNegativeNumber(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// Sending invoices to QuickBooks (Settings → QuickBooks → Invoices).
export type QboInvoiceSettings = {
  enabled: boolean; // Mark as Sent creates the invoice in QuickBooks
  itemId: string | null; // QuickBooks item for lines with no QuickBooks item (null = automatic)
  taxCodeId: string | null; // QuickBooks sales tax code for taxed invoices (null = automatic)
};

// QuickBooks account ids (null = automatic) used when creating items there.
export type ItemAccounts = {
  income: string | null; // sales of the item
  expense: string | null; // purchase cost / cost of goods sold
  asset: string | null; // inventory asset (Inventory items only)
  adjustment: string | null; // where stock changes made in the app are posted
};

export type CompanyDetails = {
  name: string;
  phone: string;
  email: string;
  website: string;
  street1: string;
  street2: string;
  city: string;
  state: string;
  zip: string;
};

const COMPANY_FIELDS: (keyof CompanyDetails)[] = [
  "name",
  "phone",
  "email",
  "website",
  "street1",
  "street2",
  "city",
  "state",
  "zip",
];

// Offline working (Settings → Offline Working). Each person's own visits in
// the window are kept on their phone so "My Visits" opens with no signal.
export type OfflineSettings = {
  enabled: boolean;
  daysBack: number; // days before today whose visits are kept
  daysAhead: number; // days after today whose visits are kept
  includePhones: boolean; // keep customer/contact phone numbers on the phone
  refreshMinutes: number; // how often an open app refreshes its copy
};

export const OFFLINE_LIMITS = {
  daysBack: { min: 0, max: 14 },
  daysAhead: { min: 0, max: 31 },
  refreshMinutes: { min: 1, max: 60 },
} as const;

// Nightly database backups (Settings → Backups).
export type BackupSettings = {
  enabled: boolean;
  retentionDays: number; // copies older than this are removed
};

export const BACKUP_LIMITS = { retentionDays: { min: 1, max: 365 } } as const;

// How the Schedule looks and what a visit starts out as (Settings → Schedule).
export type ScheduleSettings = {
  weekStartsOn: "sunday" | "monday";
  dayStartHour: number; // first hour shown in Day view
  dayEndHour: number; // last hour shown in Day view
  visitStart: string; // "HH:MM": start time given to a job dragged onto a day
  visitMinutes: number; // length given to a new visit
  recurringMonths: number; // how long a new recurring job runs
};

export const SCHEDULE_LIMITS = { visitMinutes: { min: 15, max: 1440 }, recurringMonths: { min: 1, max: 60 } } as const;

// Sales tax rates to choose from (Settings → Billing & Taxes). A rate is copied
// onto each quote, job and invoice, so changing it here only affects new ones.
export type TaxRate = {
  id: string;
  name: string;
  rate: number; // in percent
  parts: number[]; // what it's made up of (state, county, ...), each rounded by itself as in Jobber; empty = one tax
};
export type TaxRateSettings = { rates: TaxRate[]; defaultId: string | null };

// What new invoices start with (Settings → Billing & Taxes).
export type InvoiceSettings = {
  termsDays: number | null; // days from issue until payment is due, or
  termsEnd: TermsEnd | null; // the end of a month
  termsChoices: number[]; // the days to choose from
  message: string; // printed at the bottom of the invoice
  scheduleSplit: number[]; // percentages a new payment schedule starts with
  paymentName: string; // its payments are called this, numbered
};

// Emails to customers and the team (Settings → Emails). Nothing leaves the app unless `mode`
// allows it: off, only to the test addresses, or on for everyone.
export const EMAIL_MODES = ["off", "test", "on"] as const;
export type EmailSettings = {
  mode: (typeof EMAIL_MODES)[number];
  testAddresses: string[];
  from: string; // the address they come from; its domain is set up at the sending service
  replyTo: string | null; // null = whoever sent the email, as in Jobber
};
export type EmailText = { subject: string; heading?: string; message: string };
export type QuoteApprovalSettings = { requireSignature: boolean; allowChanges: boolean };

function emailText(raw: unknown): EmailText | null {
  if (!raw || typeof raw !== "object") return null;
  const { subject, heading, message } = raw as Record<string, unknown>;
  if (typeof subject !== "string" || typeof message !== "string" || !subject.trim() || !message.trim()) return null;
  const line = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 200);
  return { subject: line(subject), ...(typeof heading === "string" && { heading: line(heading) }), message: message.replace(/\r\n/g, "\n").trim().slice(0, 5000) };
}

/** Texts saved before there was a heading get this one; one that was emptied stays empty. */
const withHeading = (heading: string) => (raw: unknown) => {
  const text = emailText(raw);
  return text && { heading, ...text };
};

export const BILLING_LIMITS = { taxRate: { min: 0, max: 100 } } as const;

const MAX_LIST_LENGTH = 50;
const MAX_LIST_ITEM_LENGTH = 60;

/** Short names, one per entry: trimmed, no blanks or repeats. */
function nameList(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const names = raw
    .filter((v): v is string => typeof v === "string")
    .map((v) => v.trim().slice(0, MAX_LIST_ITEM_LENGTH))
    .filter(Boolean);
  return Array.from(new Set(names)).slice(0, MAX_LIST_LENGTH);
}

function wholeNumberIn(raw: unknown, min: number, max: number): number | null {
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** Percentages that add up to 100: a list, or typed as "50, 50". */
function percentSplit(raw: unknown): number[] | null {
  const parts = typeof raw === "string" ? raw.replaceAll("%", " ").split(/[\s,;/]+/).filter(Boolean) : raw;
  if (!Array.isArray(parts) || parts.length === 0 || parts.length > 24) return null;
  const hundredths = parts.map((part) => Math.round(Number(part) * 100));
  if (hundredths.some((n) => !Number.isFinite(n) || n <= 0)) return null;
  return hundredths.reduce((a, b) => a + b, 0) === 10_000 ? hundredths.map((n) => n / 100) : null;
}

// TESTING: the copy of Jobber (Testing → Settings).
export const TESTING_KINDS = [
  { value: "request", label: "Requests" },
  { value: "quote", label: "Quotes" },
  { value: "job", label: "Jobs" },
  { value: "visit", label: "Visits" },
  { value: "invoice", label: "Invoices" },
  { value: "time", label: "Hours" },
  { value: "quickbooks", label: "Invoices with QuickBooks" },
] as const;
// `known`: what there was to choose from when it was saved. Anything newer is on.
export type TestingSettings = { daily: boolean; kinds: string[]; known: string[] };
const ALL_KINDS: string[] = TESTING_KINDS.map((k) => k.value);

const DEFINITIONS = {
  "testing.jobber": {
    default: { daily: true, kinds: ALL_KINDS, known: ALL_KINDS } as TestingSettings,
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const { daily, kinds, known = ["quote", "job", "visit"] } = raw as Record<string, unknown>;
      if (!Array.isArray(kinds) || !Array.isArray(known)) return null;
      return { daily: daily !== false, kinds: ALL_KINDS.filter((k) => kinds.includes(k) || !known.includes(k)), known: ALL_KINDS };
    },
  } as Definition<TestingSettings>,
  // Company details (Settings → Company Settings), used on customer-facing
  // documents and the browser title.
  "company.details": {
    default: {
      name: "Stone Systems",
      phone: "",
      email: "",
      website: "",
      street1: "",
      street2: "",
      city: "",
      state: "",
      zip: "",
    } as CompanyDetails,
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const input = raw as Record<string, unknown>;
      const details = {} as CompanyDetails;
      for (const field of COMPANY_FIELDS) {
        const value = input[field];
        details[field] = typeof value === "string" ? value.trim().slice(0, 200) : "";
      }
      return details.name ? details : null;
    },
  } as Definition<CompanyDetails>,
  "offline.fieldWork": {
    default: {
      enabled: true,
      daysBack: 1,
      daysAhead: 7,
      includePhones: true,
      refreshMinutes: 5,
    } as OfflineSettings,
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const input = raw as Record<string, unknown>;
      const daysBack = wholeNumberIn(input.daysBack, OFFLINE_LIMITS.daysBack.min, OFFLINE_LIMITS.daysBack.max);
      const daysAhead = wholeNumberIn(input.daysAhead, OFFLINE_LIMITS.daysAhead.min, OFFLINE_LIMITS.daysAhead.max);
      const refreshMinutes = wholeNumberIn(
        input.refreshMinutes,
        OFFLINE_LIMITS.refreshMinutes.min,
        OFFLINE_LIMITS.refreshMinutes.max,
      );
      if (daysBack === null || daysAhead === null || refreshMinutes === null) return null;
      return {
        enabled: input.enabled !== false,
        daysBack,
        daysAhead,
        includePhones: input.includePhones !== false,
        refreshMinutes,
      };
    },
  } as Definition<OfflineSettings>,
  "schedule.view": {
    default: {
      weekStartsOn: "sunday",
      dayStartHour: 7,
      dayEndHour: 18,
      visitStart: "08:00",
      visitMinutes: 120,
      recurringMonths: 6,
    } as ScheduleSettings,
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const input = raw as Record<string, unknown>;
      const dayStartHour = wholeNumberIn(input.dayStartHour, 0, 23);
      const dayEndHour = wholeNumberIn(input.dayEndHour, 1, 24);
      const { min, max } = SCHEDULE_LIMITS.visitMinutes;
      const visitMinutes = wholeNumberIn(input.visitMinutes, min, max);
      const visitStart = typeof input.visitStart === "string" ? input.visitStart : "";
      // Settings saved before recurring jobs don't have this one.
      const months = SCHEDULE_LIMITS.recurringMonths;
      const recurringMonths = input.recurringMonths === undefined ? 6 : wholeNumberIn(input.recurringMonths, months.min, months.max);
      if (recurringMonths === null) return null;
      if (dayStartHour === null || dayEndHour === null || visitMinutes === null) return null;
      if (dayEndHour <= dayStartHour || !/^([01]\d|2[0-3]):[0-5]\d$/.test(visitStart)) return null;
      return {
        weekStartsOn: input.weekStartsOn === "monday" ? "monday" : "sunday",
        dayStartHour,
        dayEndHour,
        visitStart,
        visitMinutes,
        recurringMonths,
      };
    },
  } as Definition<ScheduleSettings>,
  "backups": {
    default: { enabled: true, retentionDays: 30 } as BackupSettings,
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const input = raw as Record<string, unknown>;
      const { min, max } = BACKUP_LIMITS.retentionDays;
      const retentionDays = wholeNumberIn(input.retentionDays, min, max);
      if (retentionDays === null) return null;
      return { enabled: input.enabled !== false, retentionDays };
    },
  } as Definition<BackupSettings>,
  "billing.taxRates": {
    default: { rates: [], defaultId: null } as TaxRateSettings,
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const input = raw as { rates?: unknown; defaultId?: unknown };
      if (!Array.isArray(input.rates)) return null;
      const { min, max } = BILLING_LIMITS.taxRate;
      const rates: TaxRate[] = [];
      for (const item of input.rates as Record<string, unknown>[]) {
        const name = typeof item?.name === "string" ? item.name.trim().slice(0, MAX_LIST_ITEM_LENGTH) : "";
        const rate = Number(item?.rate);
        if (!name || typeof item.id !== "string" || !Number.isFinite(rate) || rate < min || rate > max) return null;
        const parts = Array.isArray(item.parts) ? item.parts.map(Number) : [];
        const sum = parts.reduce((total, part) => total + part, 0);
        const usable = parts.length > 1 && parts.every((part) => part >= 0) && Math.abs(sum - rate) < 1e-6;
        rates.push({ id: item.id, name, rate: Math.round(rate * 10_000) / 10_000, parts: usable ? parts : [] });
      }
      const defaultId = rates.some((r) => r.id === input.defaultId) ? (input.defaultId as string) : null;
      return { rates, defaultId };
    },
  } as Definition<TaxRateSettings>,
  "billing.invoices": {
    default: {
      termsDays: 15, // as in Jobber
      termsEnd: null,
      termsChoices: [0, 7, 15, 30, 45, 60],
      message: "Thank you for your business. Please contact us with any questions about this invoice.",
      scheduleSplit: [50, 50],
      paymentName: "Payment",
    } as InvoiceSettings,
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const input = raw as Record<string, unknown>;
      // Saved before the end of a month could be chosen: only days.
      const terms = readTerms(String(input.termsEnd ?? input.termsDays ?? ""));
      const choices = input.termsChoices === undefined ? [0, 7, 15, 30, 45, 60] : termsChoices(input.termsChoices);
      if (!terms || sameTerms(terms, NO_TERMS) || !choices) return null;
      const scheduleSplit = input.scheduleSplit === undefined ? [50, 50] : percentSplit(input.scheduleSplit);
      if (!scheduleSplit) return null;
      const paymentName = typeof input.paymentName === "string" ? input.paymentName.trim().slice(0, MAX_LIST_ITEM_LENGTH) : "";
      return {
        ...terms,
        termsChoices: choices,
        message: typeof input.message === "string" ? input.message.trim().slice(0, 2000) : "",
        scheduleSplit,
        paymentName: paymentName || "Payment",
      };
    },
  } as Definition<InvoiceSettings>,
  // What a new recurring job starts with, as in Jobber.
  "billing.recurring": {
    default: { type: "visit", frequency: "month_end", repeat: null } as JobBilling,
    parse: readBilling,
  } as Definition<JobBilling>,
  "billing.paymentMethods": {
    // Jobber's list for a payment that was made outside it.
    default: ["Cash", "Check", "Bank transfer", "Credit card", "Cash App", "PayPal", "Venmo", "Zelle", "Other"],
    parse: (raw: unknown) => {
      const names = nameList(raw);
      return names && names.length > 0 ? names : null;
    },
  } as Definition<string[]>,
  // What time can be logged under when it isn't for a job.
  "timesheets.categories": {
    default: ["Break", "Driving", "Office", "Supplies"], // as in Jobber
    parse: nameList,
  } as Definition<string[]>,
  // Employee Hub: what the numbers given to company tools start with.
  "hub.companyToolPrefix": {
    default: "C-",
    parse: (raw: unknown) => (typeof raw === "string" ? raw.trim().slice(0, 10) : null),
  } as Definition<string>,
  "email.sending": {
    default: { mode: "off", testAddresses: [], from: "", replyTo: null } as EmailSettings,
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const input = raw as Record<string, unknown>;
      const mode = EMAIL_MODES.find((m) => m === input.mode);
      const list = (value: unknown) => parseAddresses(Array.isArray(value) ? value.join(",") : String(value ?? ""));
      const [testAddresses, from, replyTo] = [list(input.testAddresses), list(input.from), list(input.replyTo)];
      if (!mode || !testAddresses || !from || !replyTo || from.length > 1 || replyTo.length > 1) return null;
      return { mode, testAddresses, from: from[0] ?? "", replyTo: replyTo[0] ?? null };
    },
  } as Definition<EmailSettings>,
  // The texts start out as Jobber's. What {{...}} can be is in lib/email-rules.ts.
  "email.quote": {
    default: {
      subject: "Quote from {{COMPANY_NAME}} - {{CURRENT_DATE}}",
      heading: "Quote",
      message:
        "Hi {{CUSTOMER_NAME}},\n\nThank you for asking us to quote on your project.\n\nThe quote total is {{QUOTE_TOTAL}} as of {{CURRENT_DATE}}.\n\nIf you have any questions or concerns regarding this quote, please don't hesitate to get in touch with us at {{REPLY_EMAIL}}.\n\nSincerely,\n\n{{COMPANY_NAME}}",
    },
    parse: withHeading("Quote"),
  } as Definition<EmailText>,
  "email.quoteApproved": {
    default: {
      subject: "Thank you for approving quote {{QUOTE_NUMBER}}",
      heading: "Quote approved",
      message:
        "Hi {{CUSTOMER_NAME}},\n\nWe've received your approval of quote {{QUOTE_NUMBER}}. Thank you for choosing us—we'll be in touch soon with next steps.\n\nYou can open the approved quote below.\n\nIf you have any questions or concerns, please don't hesitate to get in touch with us at {{REPLY_EMAIL}}.\n\nWe appreciate your business.\n\nSincerely,\n\n{{COMPANY_NAME}}",
    },
    parse: withHeading("Quote approved"),
  } as Definition<EmailText>,
  // To the person the customer's replies go to.
  "email.quoteNotice": {
    default: {
      subject: "{{CUSTOMER_NAME}} {{RESPONSE}} quote {{QUOTE_NUMBER}}",
      heading: "Quote answered",
      message: "{{CUSTOMER_NAME}} {{RESPONSE}} quote {{QUOTE_NUMBER}} ({{QUOTE_TOTAL}}).\n\n{{RESPONSE_DETAILS}}",
    },
    parse: withHeading("Quote answered"),
  } as Definition<EmailText>,
  // To who manages the Employee Hub, when someone asks for something urgent.
  "email.urgentNeed": {
    default: {
      subject: "Urgent request from {{REQUESTED_BY}}",
      heading: "Urgent request",
      message: "{{REQUESTED_BY}} needs this urgently:\n\n{{REQUESTS}}\n\nYour reply to this email goes to {{REQUESTED_BY}}.",
    },
    parse: withHeading("Urgent request"),
  } as Definition<EmailText>,
  // Managers who don't want those emails, so a new manager gets them.
  "hub.urgentEmailSkip": {
    default: [],
    parse: (raw: unknown) => (Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : null),
  } as Definition<string[]>,
  // What a customer has to and may do on their page of a quote. As in Jobber now.
  "quotes.approval": {
    default: { requireSignature: true, allowChanges: true },
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const input = raw as Record<string, unknown>;
      return { requireSignature: input.requireSignature !== false, allowChanges: input.allowChanges !== false };
    },
  } as Definition<QuoteApprovalSettings>,
  // The "alert below" level a new truck supply starts with.
  "hub.supplyAlertBelow": {
    default: 5,
    parse: (raw: unknown) => (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= 99_999 ? raw : null),
  } as Definition<number>,
  // What someone can ask for in Things I Need. Restocking a truck is separate.
  "hub.needTypes": {
    default: ["Supplies", "Tool", "Other"],
    parse: (raw: unknown) => {
      const names = nameList(raw);
      return names && names.length > 0 ? names : null;
    },
  } as Definition<string[]>,
  // Items at or below this quantity show amber ("low") instead of green.
  "inventory.lowStockThreshold": {
    default: 5,
    parse: nonNegativeNumber,
  } as Definition<number>,
  // Which QuickBooks item types the item sync imports.
  "qbo.items.importTypes": {
    default: ["Inventory", "NonInventory", "Service", "Group"] as QboItemType[],
    parse: (raw: unknown) => {
      if (!Array.isArray(raw)) return null;
      const types = raw.filter(
        (t): t is QboItemType => typeof t === "string" && ITEM_TYPE_VALUES.includes(t),
      );
      return Array.from(new Set(types));
    },
  } as Definition<QboItemType[]>,
  // QuickBooks accounts given to items created from this app, and the account
  // stock changes made in the app are posted to. null means "automatic": copy
  // them from an existing QuickBooks item of the same type; for stock changes,
  // QuickBooks' own "Inventory Shrinkage" account, else the item's
  // cost-of-goods account.
  "qbo.items.accounts": {
    default: { income: null, expense: null, asset: null, adjustment: null } as ItemAccounts,
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const input = raw as Record<string, unknown>;
      const id = (v: unknown) => (typeof v === "string" && /^\d+$/.test(v) ? v : null);
      return {
        income: id(input.income),
        expense: id(input.expense),
        asset: id(input.asset),
        adjustment: id(input.adjustment),
      };
    },
  } as Definition<ItemAccounts>,
  "qbo.invoices": {
    default: { enabled: true, itemId: null, taxCodeId: null } as QboInvoiceSettings,
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const input = raw as Record<string, unknown>;
      const id = (v: unknown) => (typeof v === "string" && /^\d+$/.test(v) ? v : null);
      return { enabled: input.enabled !== false, itemId: id(input.itemId), taxCodeId: id(input.taxCodeId) };
    },
  } as Definition<QboInvoiceSettings>,
};

export type SettingKey = keyof typeof DEFINITIONS;
type SettingValue<K extends SettingKey> = (typeof DEFINITIONS)[K] extends Definition<infer T>
  ? T
  : never;

type Db = Pick<typeof prisma, "appSetting">;

/** Held while the list of tax rates is read and saved again, so nobody's change gets lost. */
export const lockTaxRates = (tx: Pick<typeof prisma, "$executeRaw">) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('billing.taxRates'))`;

export async function getSetting<K extends SettingKey>(key: K, db: Db = prisma): Promise<SettingValue<K>> {
  const definition = DEFINITIONS[key] as Definition<SettingValue<K>>;
  const row = await db.appSetting.findUnique({ where: { key } });
  if (!row) return definition.default;
  return definition.parse(row.value) ?? definition.default;
}

export async function setSetting<K extends SettingKey>(
  key: K,
  value: unknown,
  updatedByUserId: string,
  db: Db = prisma,
): Promise<SettingValue<K>> {
  const definition = DEFINITIONS[key] as Definition<SettingValue<K>>;
  const parsed = definition.parse(value);
  if (parsed === null) throw new Error(`Invalid value for setting ${key}`);
  const json = parsed as unknown as object;
  await db.appSetting.upsert({
    where: { key },
    create: { key, value: json, updatedByUserId },
    update: { value: json, updatedByUserId },
  });
  return parsed;
}

// ---- Internal status records (not editable settings) ----------------------
// Stored in the same table under a "status." prefix so they survive a
// QuickBooks disconnect (the connection row is removed on disconnect).

export type ItemSyncSummary = {
  at: string; // ISO time
  ok: boolean;
  created: number;
  updated: number;
  deactivated: number;
  skipped: number;
  message?: string;
  companyName?: string | null;
};

const ITEM_SYNC_STATUS_KEY = "status.qbo.itemSync";

export async function getItemSyncSummary(): Promise<ItemSyncSummary | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: ITEM_SYNC_STATUS_KEY } });
  return (row?.value as ItemSyncSummary | undefined) ?? null;
}

export async function saveItemSyncSummary(summary: ItemSyncSummary, userId: string | null) {
  const value = summary as unknown as object;
  await prisma.appSetting.upsert({
    where: { key: ITEM_SYNC_STATUS_KEY },
    create: { key: ITEM_SYNC_STATUS_KEY, value, updatedByUserId: userId },
    update: { value, updatedByUserId: userId },
  });
}
