// What each person may see and do, as in Jobber: a preset to start from, then
// their own list. No database here, so the browser and the tests can use it.

const WORK = ["view", "edit", "delete"] as const;

/** Lowest first; each level includes the ones before it. */
export const LEVELS = {
  schedule: ["view_own", "complete_own", "edit_own", "edit_all", "delete_all"],
  time: ["own_timers", "own", "all"],
  notes: ["visits", "view", "edit", "delete"],
  expenses: ["own", "all"],
  customers: ["limited", "view", "edit", "delete"],
  requests: WORK,
  quotes: WORK,
  jobs: WORK,
  invoices: WORK,
  offices: ["view", "edit"],
} as const;

/**
 * Simply on or off. From products on they aren't in Jobber's list: visits,
 * inventory, vendors and hubPage open that page, hub manages everyone's hub.
 */
export const SWITCHES = [
  "files", "pricing", "jobCosting", "payments", "reports",
  "products", "stock", "paymentsPage", "visits", "inventory", "vendors", "hubPage", "hub",
] as const;

/** Pages that can be left out of someone's menu. */
export const MENUS = ["customers", "requests", "quotes", "jobs", "invoices"] as const;

export type Area = keyof typeof LEVELS;
export type Level<A extends Area> = (typeof LEVELS)[A][number];
export type Switch = (typeof SWITCHES)[number];
export type Menu = (typeof MENUS)[number];

export type Permissions = { [A in Area]: Level<A> | null } & { [S in Switch]: boolean } & { menu: Menu[] };
export type Access = { admin: boolean; permissions: Permissions };

const OFF = Object.fromEntries(SWITCHES.map((name) => [name, false])) as { [S in Switch]: boolean };

// Read in Jobber on 1 Jan 2027. Offices, products, stock and the Payments
// page are ours: see docs/proposals/2026-12-18-team-permissions.md.
const fieldCrew: Permissions = {
  ...OFF,
  schedule: "complete_own",
  time: "own_timers",
  notes: "edit",
  expenses: "own",
  customers: "view",
  requests: "view",
  quotes: null,
  jobs: "view",
  invoices: null,
  offices: null,
  visits: true,
  hubPage: true,
  menu: [],
};
const seniorFieldCrew: Permissions = {
  ...fieldCrew,
  schedule: "edit_own",
  files: true,
  pricing: true,
  payments: true,
  customers: "edit",
  quotes: "edit",
  jobs: "edit",
  invoices: "edit",
  offices: "view",
  inventory: true,
  vendors: true,
  menu: ["customers", "requests", "quotes", "jobs"],
};
const crewLead: Permissions = { ...seniorFieldCrew, schedule: "edit_all", time: "all", requests: "edit", menu: [...MENUS] };
const manager: Permissions = {
  ...crewLead,
  notes: "delete",
  expenses: "all",
  customers: "delete",
  requests: "delete",
  quotes: "delete",
  jobs: "delete",
  invoices: "delete",
  offices: "edit",
  jobCosting: true,
  reports: true,
  hub: true,
};

export const PRESETS = { fieldCrew, seniorFieldCrew, crewLead, manager };
export type Preset = keyof typeof PRESETS;
export const PRESET_LABELS: Record<Preset, string> = {
  fieldCrew: "Field crew",
  seniorFieldCrew: "Senior field crew",
  crewLead: "Crew lead",
  manager: "Manager",
};

export function allows<A extends Area>(access: Access, area: A, level: Level<A>): boolean {
  if (access.admin) return true;
  const levels: readonly string[] = LEVELS[area];
  const held = access.permissions[area];
  return held !== null && levels.indexOf(held) >= levels.indexOf(level);
}

export function isOn(access: Access, name: Switch): boolean {
  return access.admin || access.permissions[name];
}

export function inMenu(access: Access, menu: Menu): boolean {
  return access.admin || (access.permissions[menu] !== null && access.permissions.menu.includes(menu));
}

/**
 * Reads what was stored or sent. Anything missing or unknown counts as not
 * allowed, and what depends on a permission that's off goes off with it.
 * Someone saved before these pages had their own permission keeps what they
 * could open then.
 */
export function readPermissions(value: unknown): Permissions {
  const given = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const level = (area: Area) => ((LEVELS[area] as readonly unknown[]).includes(given[area]) ? given[area] : null);
  const p = {
    ...Object.fromEntries((Object.keys(LEVELS) as Area[]).map((area) => [area, level(area)])),
    ...Object.fromEntries(SWITCHES.map((name) => [name, given[name] === true])),
    menu: MENUS.filter((menu) => Array.isArray(given.menu) && given.menu.includes(menu) && level(menu) !== null),
  } as Permissions;

  const access = { admin: false, permissions: p };
  const before = (name: Switch, could: boolean) => {
    if (value && typeof value === "object" && !(name in value)) p[name] = could;
  };
  before("visits", p.schedule !== null);
  before("inventory", p.pricing);
  before("vendors", inMenu(access, "customers"));
  before("hubPage", true);
  // Quotes and invoices are all prices: without those they can only be off.
  if (!p.pricing) {
    p.quotes = null;
    p.invoices = null;
    p.menu = p.menu.filter((menu) => menu !== "quotes" && menu !== "invoices");
  }
  // These pages are lists of prices and amounts.
  if (!p.pricing) p.products = p.stock = p.paymentsPage = p.inventory = false;
  if (!p.inventory) p.products = p.stock = false; // changed on that page
  if (!allows(access, "customers", "view")) p.vendors = false;
  if (p.schedule === null) p.visits = false;
  if (!p.hubPage) p.hub = false;
  if (!p.pricing || !allows(access, "customers", "edit") || !allows(access, "invoices", "edit")) p.payments = false;
  if (!p.pricing || p.time !== "all" || p.expenses !== "all" || p.jobs === null) p.jobCosting = false;
  return p;
}

/** The preset these permissions are exactly, or null when they're custom. */
export function presetOf(permissions: Permissions): Preset | null {
  const text = (p: Permissions) => JSON.stringify(readPermissions(p));
  return (Object.keys(PRESETS) as Preset[]).find((key) => text(PRESETS[key]) === text(permissions)) ?? null;
}

/** "Administrator", a preset's name, or "Custom". */
export function accessLabel({ admin, permissions }: Access): string {
  if (admin) return "Administrator";
  const preset = presetOf(permissions);
  return preset ? PRESET_LABELS[preset] : "Custom";
}
