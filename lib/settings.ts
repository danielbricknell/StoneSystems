// Admin-editable business settings, stored in the app_settings table.
//
// Every value the business might want to change lives here with a sensible
// default, so behaviour can change from Settings without a code change.
// A missing or invalid row falls back to the default. Server-only.

import { prisma } from "./prisma";
import { isDateString } from "./time";

// The phrase an admin must type to delete all inventory. A safety mechanism,
// not a business value, so it stays in code.
export const DELETE_INVENTORY_PHRASE = "DELETE ALL INVENTORY";

// QuickBooks Online item types the app knows how to import. Group, Bundle and
// Category items aren't sellable lines, so they're never offered.
export const QBO_ITEM_TYPES = [
  { value: "Inventory", label: "Inventory (tracked stock)" },
  { value: "NonInventory", label: "Non-inventory (products not tracked)" },
  { value: "Service", label: "Service (labour, call-outs)" },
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

// Pay periods (Settings → Timesheets), as in Jobber's Timesheets → Settings →
// Pay periods. Weekly and bi-weekly periods repeat from `startsOn`;
// semi-monthly ones are the 1st–15th and the 16th–end of each month.
export const PAY_PERIOD_FREQUENCIES = [
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Bi-weekly" },
  { value: "semimonthly", label: "Semi-monthly" },
] as const;

export type PayPeriodFrequency = (typeof PAY_PERIOD_FREQUENCIES)[number]["value"];

export type PayPeriodSettings = {
  frequency: PayPeriodFrequency;
  startsOn: string; // "YYYY-MM-DD": the day a past pay period started
};

const FREQUENCY_VALUES: readonly string[] = PAY_PERIOD_FREQUENCIES.map((f) => f.value);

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
};

export const SCHEDULE_LIMITS = { visitMinutes: { min: 15, max: 1440 } } as const;

function wholeNumberIn(raw: unknown, min: number, max: number): number | null {
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

const DEFINITIONS = {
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
  "timesheets.payPeriod": {
    default: { frequency: "semimonthly", startsOn: "2026-11-29" } as PayPeriodSettings,
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const input = raw as Record<string, unknown>;
      const frequency = typeof input.frequency === "string" ? input.frequency : "";
      const startsOn = typeof input.startsOn === "string" ? input.startsOn : "";
      if (!FREQUENCY_VALUES.includes(frequency) || !isDateString(startsOn)) return null;
      return { frequency: frequency as PayPeriodFrequency, startsOn };
    },
  } as Definition<PayPeriodSettings>,
  "schedule.view": {
    default: {
      weekStartsOn: "sunday",
      dayStartHour: 7,
      dayEndHour: 18,
      visitStart: "08:00",
      visitMinutes: 120,
    } as ScheduleSettings,
    parse: (raw: unknown) => {
      if (!raw || typeof raw !== "object") return null;
      const input = raw as Record<string, unknown>;
      const dayStartHour = wholeNumberIn(input.dayStartHour, 0, 23);
      const dayEndHour = wholeNumberIn(input.dayEndHour, 1, 24);
      const { min, max } = SCHEDULE_LIMITS.visitMinutes;
      const visitMinutes = wholeNumberIn(input.visitMinutes, min, max);
      const visitStart = typeof input.visitStart === "string" ? input.visitStart : "";
      if (dayStartHour === null || dayEndHour === null || visitMinutes === null) return null;
      if (dayEndHour <= dayStartHour || !/^([01]\d|2[0-3]):[0-5]\d$/.test(visitStart)) return null;
      return {
        weekStartsOn: input.weekStartsOn === "monday" ? "monday" : "sunday",
        dayStartHour,
        dayEndHour,
        visitStart,
        visitMinutes,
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
  // Items at or below this quantity show amber ("low") instead of green.
  "inventory.lowStockThreshold": {
    default: 5,
    parse: nonNegativeNumber,
  } as Definition<number>,
  // Which QuickBooks item types the item sync imports.
  "qbo.items.importTypes": {
    default: ["Inventory", "NonInventory", "Service"] as QboItemType[],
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
};

export type SettingKey = keyof typeof DEFINITIONS;
type SettingValue<K extends SettingKey> = (typeof DEFINITIONS)[K] extends Definition<infer T>
  ? T
  : never;

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const definition = DEFINITIONS[key] as Definition<SettingValue<K>>;
  const row = await prisma.appSetting.findUnique({ where: { key } });
  if (!row) return definition.default;
  return definition.parse(row.value) ?? definition.default;
}

export async function setSetting<K extends SettingKey>(
  key: K,
  value: unknown,
  updatedByUserId: string,
): Promise<SettingValue<K>> {
  const definition = DEFINITIONS[key] as Definition<SettingValue<K>>;
  const parsed = definition.parse(value);
  if (parsed === null) throw new Error(`Invalid value for setting ${key}`);
  const json = parsed as unknown as object;
  await prisma.appSetting.upsert({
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
