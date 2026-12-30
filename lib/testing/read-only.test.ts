import assert from "node:assert/strict";
import { test } from "node:test";
import { assertReadOnly, assertSelect } from "./read-only";

test("reading is allowed", () => {
  assertReadOnly("{ account { name } }");
  assertReadOnly("query Jobs($after: String) { jobs(first: 10, after: $after) { nodes { ...J } } } fragment J on Job { id }");
  assertReadOnly('query { jobs(searchTerm: "mutation { x }") { nodes { id } } } # mutation');
});

test("anything that could change Jobber is refused", () => {
  for (const source of [
    "mutation { clientDelete(id: 1) { id } }",
    "MUTATION { a }",
    "Mutation X { a }",
    "# a note\nmutation { a }",
    "query A { a } mutation B { b }",
    "query A { a }mutation{ b }",
    "subscription { a }",
    'query { a(x: "oops) }\nmutation { b }',
    '{ a(x: """y""") } mutation { b }',
    "query A { a } query B { b }",
    "",
    "query { a",
    "{ a } }",
  ]) {
    assert.throws(() => assertReadOnly(source), /only reading/, source);
  }
});

test("a refused request never leaves the app", async () => {
  const { jobberRead } = await import("./jobber");
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return new Response("{}");
  }) as typeof fetch;
  try {
    await assert.rejects(jobberRead("mutation { a }"), /only reading/);
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(calls, 0);
});

test("only a SELECT goes to the real QuickBooks", () => {
  assertSelect("SELECT Id, DocNumber FROM Invoice WHERE TxnDate >= '2026-01-01' ORDERBY Id STARTPOSITION 1 MAXRESULTS 1000");
  for (const source of ["", "DELETE FROM Invoice", "UPDATE Invoice SET x = 1", "SELECT * FROM Invoice; DELETE", "x SELECT * FROM Invoice"]) assert.throws(() => assertSelect(source), /only reading/, source);
});
