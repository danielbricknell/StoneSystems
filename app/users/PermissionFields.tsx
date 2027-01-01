"use client";

import { useState } from "react";
import { groupsFor } from "@/components/nav-items";
import {
  LEVELS,
  PRESET_LABELS,
  PRESETS,
  presetOf,
  readPermissions,
  type Access,
  type Area,
  type Menu,
  type Permissions,
  type Preset,
  type Switch,
} from "@/lib/permission-rules";

// The Permissions section of a person's page, as in Jobber: Make
// administrator, the presets, then the whole list. Changing anything in the
// list makes them Custom.

const PRESET_NOTES: Record<Preset, { can: string[]; cannot: string[] }> = {
  fieldCrew: {
    can: ["See their own schedule and mark work complete", "Start and stop timers", "Add notes and photos on their jobs"],
    cannot: ["See anyone else's schedule", "Change their schedule", "Type in or change times", "See prices or costs"],
  },
  seniorFieldCrew: {
    can: ["Everything Field crew can do, plus:", "See all customer files", "See prices", "Create and edit customers, quotes, jobs and invoices", "Record payments"],
    cannot: ["Change anyone else's schedule", "Change everyone's timesheets", "See reports"],
  },
  crewLead: {
    can: ["Everything Senior field crew can do, plus:", "See and change everyone's schedule", "Change everyone's timesheets"],
    cannot: ["See profit", "See reports"],
  },
  manager: {
    can: ["Everything Crew lead can do, plus:", "Delete customers, quotes, jobs and invoices", "See profit and reports", "Manage everyone's Employee Hub"],
    cannot: ["Change products, stock or settings", "Open the Payments page", "Manage the team"],
  },
};

const WORK_LEVELS = { view: "View only", edit: "View, create and edit", delete: "View, create, edit and delete" };
const LEVEL_LABELS: { [A in Area]: Record<string, string> } = {
  schedule: {
    view_own: "View their own schedule",
    complete_own: "View and complete their own schedule",
    edit_own: "Edit their own schedule",
    edit_all: "Edit everyone's schedule",
    delete_all: "Edit and delete everyone's schedule",
  },
  time: {
    own_timers: "Start and stop their own timers",
    own: "Track, type in and edit their own time",
    all: "Manage and approve everyone's timesheets",
  },
  notes: { visits: "View notes on jobs only", view: "View all notes", edit: "View all and add notes and photos", delete: "View all, add, and delete anyone's" },
  expenses: { own: "View, record and edit their own", all: "View, record and edit everyone's" },
  customers: {
    limited: "View customer name and address only",
    view: "View full customer and property info",
    edit: "View and edit full customer and property info",
    delete: "View, edit and delete full customer and property info",
  },
  requests: WORK_LEVELS,
  quotes: WORK_LEVELS,
  jobs: WORK_LEVELS,
  invoices: WORK_LEVELS,
  offices: { view: "View only", edit: "View, create and edit" },
};

type Row =
  | { area: Area; title: string; note?: string; optional?: boolean; menu?: Menu }
  | { name: Switch; title: string; note: string };

const ROWS: Row[] = [
  { area: "schedule", title: "Schedule", optional: true },
  { name: "visits", title: "My Visits", note: "The page with their own visits, which also works without signal. Needs the schedule." },
  { area: "time", title: "Time tracking and timesheets", note: "Without it they can't clock in, and there is no Timesheets page.", optional: true },
  { area: "notes", title: "Notes and photos" },
  { name: "files", title: "All customer files", note: "Without it they see the files on their own jobs." },
  { area: "expenses", title: "Expenses", optional: true },
  { name: "pricing", title: "Show pricing", note: "Needed for quotes, invoices, and changing line items on jobs." },
  { name: "jobCosting", title: "Job costing", note: "Shows costs and profit. Needs pricing, and everyone's timesheets and expenses." },
  { area: "customers", title: "Customers and properties", note: "Who can edit these can also edit vendors, if they can open them.", menu: "customers" },
  { name: "vendors", title: "Vendors", note: "Open the Vendors page. Needs full customer info. Not in Jobber." },
  { area: "requests", title: "Requests", optional: true, menu: "requests" },
  { area: "quotes", title: "Quotes", optional: true, menu: "quotes" },
  { area: "jobs", title: "Jobs", optional: true, menu: "jobs" },
  { area: "invoices", title: "Invoices", optional: true, menu: "invoices" },
  { name: "payments", title: "Record payments", note: "Needs pricing, and editing customers and invoices." },
  { name: "reports", title: "Reports", note: "They only see the reports their other permissions allow." },
  { name: "inventory", title: "Inventory", note: "Open the Inventory page. Needs pricing." },
  { name: "products", title: "Products & Services", note: "Add and change items, prices and costs. Needs Inventory. Not in Jobber's list: there only administrators can." },
  { name: "stock", title: "Change stock counts", note: "Changes are sent to QuickBooks. Needs Inventory." },
  { name: "paymentsPage", title: "Payments page", note: "The list of all payments. Needs pricing. In Jobber only administrators see it." },
  { area: "offices", title: "Offices", optional: true },
  { name: "hubPage", title: "Employee Hub", note: "Open the Employee Hub, with their own tasks, tools, supplies and requests. Not in Jobber." },
  { name: "hub", title: "Manage everyone's Employee Hub", note: "See and change everyone's, and the company tools. Needs Employee Hub. Not in Jobber." },
];

export function PermissionFields({ access, self }: { access: Access; self?: boolean }) {
  const [admin, setAdmin] = useState(access.admin);
  const [chosen, setChosen] = useState<Permissions>(access.permissions);
  const preset = presetOf(chosen);
  // Off, and it would stay off until the permissions it needs are on.
  const blocked = (name: Switch) => !readPermissions({ ...chosen, [name]: true })[name];
  const pages = groupsFor({ admin, permissions: chosen }).flat().map((page) => page.label);
  const change = (part: Partial<Permissions>) => setChosen((now) => readPermissions({ ...now, ...part }));

  return (
    <fieldset className="permissions" disabled={self}>
      <legend className="section-title">Permissions</legend>
      {self && <p className="meta">You can&apos;t change your own permissions; ask another administrator.</p>}
      <input type="hidden" name="permissions" value={JSON.stringify(chosen)} />
      <label className="permission-switch">
        <input type="checkbox" name="isAdmin" checked={admin} onChange={(e) => setAdmin(e.target.checked)} />
        <span>
          <strong>Make administrator</strong>
          <span className="meta">They can do everything, including settings, QuickBooks and managing the team.</span>
        </span>
      </label>

      <div role="status">
        <p className="detail-label">Pages in their menu</p>
        <p>{pages.join(", ")}</p>
        {!admin && <p className="meta">Other pages don&apos;t show for them. Change which under Customize permissions.</p>}
      </div>

      {!admin && (
        <>
          <p className="detail-label">Preset permission levels</p>
          <div className="preset-cards">
            {(Object.keys(PRESETS) as Preset[]).map((key) => (
              <label key={key} className={`preset-card${preset === key ? " chosen" : ""}`}>
                <span className="preset-name">
                  <input type="radio" name="preset" checked={preset === key} onChange={() => setChosen(PRESETS[key])} />
                  <strong>{PRESET_LABELS[key]}</strong>
                </span>
                <span className="meta">Can do</span>
                <ul>{PRESET_NOTES[key].can.map((line) => <li key={line}>{line}</li>)}</ul>
                <span className="meta">Can&apos;t do</span>
                <ul>{PRESET_NOTES[key].cannot.map((line) => <li key={line}>{line}</li>)}</ul>
              </label>
            ))}
          </div>

          <details className="permission-list" open={preset === null}>
            <summary>{preset === null ? "Custom permissions" : "Customize permissions"}</summary>
            {ROWS.map((row) =>
              "name" in row ? (
                <label key={row.name} className="permission-switch">
                  <input type="checkbox" checked={chosen[row.name]} disabled={blocked(row.name)} onChange={(e) => change({ [row.name]: e.target.checked })} />
                  <span>
                    <strong>{row.title}</strong>
                    <span className="meta">{row.note}</span>
                  </span>
                </label>
              ) : (
                <div key={row.area} className="permission-row field">
                  <label htmlFor={`permission-${row.area}`}>
                    <strong>{row.title}</strong>
                  </label>
                  {row.note && <span className="meta">{row.note}</span>}
                  <select
                    id={`permission-${row.area}`}
                    value={chosen[row.area] ?? ""}
                    disabled={!chosen.pricing && (row.area === "quotes" || row.area === "invoices")}
                    onChange={(e) => change({ [row.area]: e.target.value || null })}
                  >
                    {(row.optional || chosen[row.area] === null) && <option value="">No access</option>}
                    {LEVELS[row.area].map((level) => (
                      <option key={level} value={level}>
                        {LEVEL_LABELS[row.area][level]}
                      </option>
                    ))}
                  </select>
                  {row.menu && chosen[row.area] !== null && (
                    <label className="permission-menu">
                      <input
                        type="checkbox"
                        checked={chosen.menu.includes(row.menu)}
                        onChange={(e) =>
                          change({ menu: e.target.checked ? [...chosen.menu, row.menu!] : chosen.menu.filter((menu) => menu !== row.menu) })
                        }
                      />
                      Show in their menu
                    </label>
                  )}
                </div>
              ),
            )}
          </details>
        </>
      )}
    </fieldset>
  );
}
