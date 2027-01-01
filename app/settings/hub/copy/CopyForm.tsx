"use client";

import { useRef, useState, useTransition } from "react";
import type { Choices } from "@/lib/old-hub";
import type { Report } from "@/lib/old-hub-copy";
import { checkOrCopy } from "./actions";

type Kind = keyof Choices;

function Choose({ label, value, options, onChange }: { label: string; value: string; options: { id: string; name: string }[]; onChange: (id: string) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Leave out</option>
      {options.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
}

export function CopyForm() {
  const [file, setFile] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const latest = useRef(0);

  function run(text: string, choices: Choices | null, copy: boolean) {
    setProblem(null);
    const asked = ++latest.current;
    start(async () => {
      try {
        const next = await checkOrCopy(text, choices, copy);
        if (asked !== latest.current) return; // something else was chosen meanwhile
        if (next) setReport(next);
        else setProblem("That isn't the old hub's file.");
      } catch {
        setProblem("That didn't work. Nothing is ever added twice, so it's safe to try again.");
      }
    });
  }

  async function choose(chosen: File | undefined) {
    setReport(null);
    if (!chosen) return setFile(null);
    const text = await chosen.text();
    setFile(text);
    run(text, null, false);
  }

  const change = (kind: Kind, id: string) => (to: string) => {
    if (!file || !report) return;
    const choices = { ...report.choices, [kind]: { ...report.choices[kind], [id]: to } };
    setReport({ ...report, choices, copied: false });
    run(file, choices, false);
  };
  const total = report?.lines.reduce((sum, line) => sum + line.added, 0) ?? 0;

  return (
    <div className="stack">
      <div className="card stack">
        <label className="field">
          <span>The old hub&apos;s file</span>
          <input type="file" accept=".json,application/json" disabled={busy} onChange={(event) => choose(event.target.files?.[0])} />
        </label>
        {problem && (
          <p className="notice notice-danger" role="alert">
            {problem}
          </p>
        )}
        {busy && <p role="status">Working…</p>}
      </div>

      {report && (
        <>
          <div className="card stack">
            <p className="section-title">Who is who</p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>In the old hub</th>
                    <th>In Manage Team</th>
                    <th>Their truck</th>
                  </tr>
                </thead>
                <tbody>
                  {report.people.map(({ id, name, has, needsTruck }) => (
                    <tr key={id}>
                      <td>
                        {name}
                        <div className="meta">{has}</div>
                      </td>
                      <td>
                        <Choose label={`${name} in Manage Team`} value={report.choices.people[id] ?? ""} options={report.options.users} onChange={change("people", id)} />
                      </td>
                      <td>
                        {needsTruck ? (
                          <Choose label={`${name}'s truck`} value={report.choices.trucks[id] ?? ""} options={report.options.trucks} onChange={change("trucks", id)} />
                        ) : (
                          <span className="meta">Nothing for a truck</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {report.shared > 0 && (
                    <tr>
                      <td>
                        Old shared truck list
                        <div className="meta">{report.shared} supplies</div>
                      </td>
                      <td />
                      <td>
                        <Choose label="Truck for the old shared list" value={report.choices.trucks.shared ?? ""} options={report.options.trucks} onChange={change("trucks", "shared")} />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {report.offices.map(({ id, name }) => (
              <label key={id} className="field">
                <span>Company tools in {name} go to</span>
                <Choose label={`Office for company tools in ${name}`} value={report.choices.offices[id] ?? ""} options={report.options.offices} onChange={change("offices", id)} />
              </label>
            ))}
          </div>

          <div className="card stack">
            <p className="section-title">{report.copied ? "Copied" : "What will be copied"}</p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th />
                    <th className="num">{report.copied ? "Added" : "To add"}</th>
                    <th className="num">Here already</th>
                    <th className="num">Left out</th>
                  </tr>
                </thead>
                <tbody>
                  {report.lines.map(({ what, added, there, leftOut }) => (
                    <tr key={what}>
                      <td>{what}</td>
                      <td className="num">{added}</td>
                      <td className="num">{there}</td>
                      <td className="num">{leftOut > 0 ? <strong className="task-bad">{leftOut}</strong> : 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {report.notes.length > 0 && (
              <details open={report.notes.length <= 10}>
                <summary>Worth checking ({report.notes.length})</summary>
                <ul>
                  {report.notes.map((note, i) => (
                    <li key={i}>{note}</li>
                  ))}
                </ul>
              </details>
            )}
            {report.copied ? (
              <p className="notice notice-success" role="status">
                Copied. Check it in the Employee Hub, then stop using the old one.
              </p>
            ) : (
              <div>
                <button type="button" className="btn" disabled={busy || total === 0} onClick={() => file && run(file, report.choices, true)}>
                  {total === 0 ? "Nothing to copy" : `Copy ${total} ${total === 1 ? "record" : "records"}`}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
