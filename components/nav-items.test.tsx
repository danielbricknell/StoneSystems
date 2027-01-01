import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { PRESETS, readPermissions, type Permissions } from "@/lib/permission-rules";

// Outside Next.js the icons, made as the file loads, look for React here.
(globalThis as { React?: typeof React }).React = React;
const { createItemsFor, groupsFor, tabsFor } = require("./nav-items") as typeof import("./nav-items");

const may = (permissions: Permissions, admin = false) => ({ admin, permissions });
const pages = (access: ReturnType<typeof may>) => groupsFor(access).flat().map((item) => item.label);
const manager = (part: Partial<Permissions>) => may(readPermissions({ ...PRESETS.manager, ...part }));

test("the sidebar has only the pages someone may open", () => {
  assert.deepEqual(pages(may(PRESETS.fieldCrew)), ["Home", "Schedule", "My Visits", "Expenses", "Timesheets", "Employee Hub"]);
  assert.deepEqual(pages(may(readPermissions(null))), ["Home"]);
  assert.equal(pages(may(readPermissions(null), true)).length, 17);
});

test("every page but Home can be taken away on its own", () => {
  const off: [string, Partial<Permissions>][] = [
    ["My Visits", { visits: false }],
    ["Requests", { requests: null }],
    ["Quotes", { quotes: null }],
    ["Jobs", { jobs: null }],
    ["Invoices", { invoices: null }],
    ["Payments", { paymentsPage: false }],
    ["Inventory", { inventory: false }],
    ["Vendors", { vendors: false }],
    ["Expenses", { expenses: null }],
    ["Timesheets", { time: null }],
    ["Employee Hub", { hubPage: false }],
    ["Reports", { reports: false }],
    ["Offices", { offices: null }],
  ];
  const all = pages(manager({ paymentsPage: true }));
  for (const [label, part] of off) {
    assert.deepEqual(pages(manager({ paymentsPage: true, ...part })), all.filter((page) => page !== label), label);
  }
  assert.deepEqual(pages(manager({ paymentsPage: true, schedule: null })), all.filter((page) => page !== "Schedule" && page !== "My Visits"));
  assert.deepEqual(pages(manager({ paymentsPage: true, menu: PRESETS.manager.menu.filter((menu) => menu !== "customers") })), all.filter((page) => page !== "Customers"));
});

test("the phone's tabs and Create leave out what someone may not open", () => {
  assert.deepEqual(tabsFor(manager({})).map((tab) => tab.label), ["Home", "Schedule", "Timesheet", "Search", "More"]);
  assert.deepEqual(tabsFor(manager({ schedule: null, time: null })).map((tab) => tab.label), ["Home", "Search", "More"]);
  assert.deepEqual(createItemsFor(manager({ jobs: null })).map((item) => item.label), ["Customer", "Request", "Quote", "Invoice"]);
});
