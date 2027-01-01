import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accessLabel, allows, inMenu, isOn, PRESETS, presetOf, readPermissions, type Preset } from "./permission-rules";

const as = (preset: Preset) => ({ admin: false, permissions: PRESETS[preset] });

test("a level includes the ones below it and not the ones above", () => {
  assert.equal(allows(as("crewLead"), "jobs", "view"), true);
  assert.equal(allows(as("crewLead"), "jobs", "edit"), true);
  assert.equal(allows(as("crewLead"), "jobs", "delete"), false);
  assert.equal(allows(as("fieldCrew"), "quotes", "view"), false);
});

test("an administrator may do everything, whatever is stored", () => {
  const admin = { admin: true, permissions: readPermissions(null) };
  assert.equal(allows(admin, "invoices", "delete"), true);
  assert.equal(isOn(admin, "stock"), true);
  assert.equal(inMenu(admin, "invoices"), true);
});

test("nothing stored, or nonsense, allows nothing", () => {
  for (const value of [null, "x", [], { jobs: "everything", pricing: "true", menu: "jobs" }]) {
    const p = readPermissions(value);
    assert.equal(p.jobs, null);
    assert.equal(p.pricing, false);
    assert.deepEqual(p.menu, []);
  }
});

test("presets survive being stored, so none breaks its own rules", () => {
  for (const key of Object.keys(PRESETS) as Preset[]) {
    assert.deepEqual(readPermissions(JSON.parse(JSON.stringify(PRESETS[key]))), PRESETS[key]);
    assert.equal(presetOf(PRESETS[key]), key);
  }
});

test("without prices there are no quotes, invoices, payments, job costing, products, stock or Payments page", () => {
  const p = readPermissions({ ...PRESETS.manager, pricing: false, products: true, stock: true, paymentsPage: true });
  assert.deepEqual([p.products, p.stock, p.paymentsPage], [false, false, false]);
  assert.deepEqual([p.quotes, p.invoices, p.payments, p.jobCosting], [null, null, false, false]);
  assert.deepEqual(p.menu, ["customers", "requests", "jobs"]);
});

test("only managers and administrators see profit; only administrators change stock, products and open Payments", () => {
  assert.equal(isOn(as("crewLead"), "jobCosting"), false);
  assert.equal(isOn(as("manager"), "jobCosting"), true);
  assert.deepEqual([isOn(as("crewLead"), "hub"), isOn(as("manager"), "hub")], [false, true]);
  for (const name of ["stock", "products", "paymentsPage"] as const) assert.equal(isOn(as("manager"), name), false);
});

test("someone saved before pages had their own permission keeps the pages they could open", () => {
  const { visits, inventory, vendors, hubPage, ...before } = PRESETS.manager;
  const pages = (value: object) => {
    const p = readPermissions(value);
    return [p.visits, p.inventory, p.vendors, p.hubPage];
  };
  assert.deepEqual(pages(before), [visits, inventory, vendors, hubPage]);
  assert.deepEqual(pages({ ...before, menu: [] }), [true, true, false, true]);
  assert.deepEqual(pages({ ...before, pricing: false, schedule: null }), [false, false, true, true]);
  // Turned off since then: stays off.
  assert.deepEqual(pages({ ...PRESETS.manager, visits: false, inventory: false, vendors: false, hubPage: false }), [false, false, false, false]);
});

test("a page's permission goes off with what it needs", () => {
  assert.equal(readPermissions({ ...PRESETS.manager, schedule: null }).visits, false);
  assert.equal(readPermissions({ ...PRESETS.manager, pricing: false }).inventory, false);
  const noInventory = readPermissions({ ...PRESETS.manager, products: true, stock: true, inventory: false });
  assert.deepEqual([noInventory.products, noInventory.stock], [false, false]);
  assert.equal(readPermissions({ ...PRESETS.manager, customers: "limited" }).vendors, false);
  assert.equal(readPermissions({ ...PRESETS.manager, hubPage: false }).hub, false);
});

test("one changed permission makes someone Custom", () => {
  assert.equal(accessLabel(as("manager")), "Manager");
  assert.equal(accessLabel({ admin: false, permissions: { ...PRESETS.manager, reports: false } }), "Custom");
  assert.equal(accessLabel({ admin: true, permissions: PRESETS.fieldCrew }), "Administrator");
});

test("the migration gives office staff the Manager preset and crew what Jobber's crew have", () => {
  const sql = readFileSync("prisma/migrations/20270101180000_add_user_permissions/migration.sql", "utf8");
  const [office, crew] = [...sql.matchAll(/'(\{[^']*\})'::jsonb/g)].map((m) => JSON.parse(m[1]!));
  const hub = readFileSync("prisma/migrations/20270101210000_add_employee_hub_tools/migration.sql", "utf8");
  const [added, before] = [...hub.matchAll(/'(\{[^']*\})'::jsonb/g)].map((m) => JSON.parse(m[1]!));
  assert.deepEqual(before, office);
  assert.deepEqual(readPermissions({ ...office, ...added }), PRESETS.manager);
  assert.equal(readPermissions(crew).hub, false);
  assert.deepEqual(readPermissions(crew), { ...PRESETS.fieldCrew, time: "own" });
});
