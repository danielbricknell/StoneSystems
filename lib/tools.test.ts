// Run: npx tsx --test lib/*.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { holdProblem, initialsOf, nextNumber, readPrefix, sameNumber, tidyNumber, toolLabel } from "./tools";

test("the digits at the end of a tool number are padded to three", () => {
  assert.equal(tidyNumber(" 7 "), "007");
  assert.equal(tidyNumber(" c-7 "), "c-007");
  assert.equal(tidyNumber("M18"), "M018");
  assert.equal(tidyNumber("1204"), "1204");
  assert.equal(tidyNumber("Saw"), "Saw");
});

test("a number typed another way is the same number", () => {
  assert.equal(sameNumber("7", "007"), true);
  assert.equal(sameNumber("c-7", "C-007"), true);
  assert.equal(sameNumber("C-7", "7"), false);
});

test("the next number is one more than the highest, leaving out serial numbers", () => {
  assert.equal(nextNumber([]), "001");
  assert.equal(nextNumber(["C-002", "C-014"], "C-"), "C-015");
  assert.equal(nextNumber(["004", "12345678901", "Saw"]), "005");
  assert.equal(nextNumber(["999"]), "1000");
  assert.equal(nextNumber(["C1001", "c1002"], "C1"), "C1003"); // a prefix ending in a digit
});

test("initials come from up to three words of a name", () => {
  assert.equal(initialsOf("Mary-Ann o'Neil (truck 2)"), "MAO");
  assert.equal(initialsOf("Sam"), "S");
  assert.equal(initialsOf(""), "");
});

test("a prefix is short, upper case letters, digits and dashes", () => {
  assert.equal(readPrefix(" ab "), "AB");
  assert.equal(readPrefix(""), null);
  assert.equal(readPrefix(null), null);
  for (const bad of ["ABCDEF", "A B", "A/B"]) assert.equal(readPrefix(bad), "invalid", bad);
});

test("a truck's tools show its prefix", () => {
  assert.equal(toolLabel("014", "AB"), "AB-014");
  assert.equal(toolLabel("014", null), "014");
});

test("crew can only take a free tool and return their own", () => {
  const crew = { by: "me", manages: false };
  assert.equal(holdProblem({ ...crew, holderId: null, to: "me" }), null);
  assert.equal(holdProblem({ ...crew, holderId: "me", to: null }), null);
  assert.equal(holdProblem({ ...crew, holderId: "other", to: "me" }), "taken");
  assert.equal(holdProblem({ ...crew, holderId: "other", to: null }), "not-yours");
  assert.equal(holdProblem({ ...crew, holderId: null, to: "other" }), "not-yours");
  assert.equal(holdProblem({ ...crew, holderId: "me", to: "other" }), "not-yours");
});

test("managers can put a tool with anyone", () => {
  assert.equal(holdProblem({ by: "me", manages: true, holderId: "a", to: "b" }), null);
  assert.equal(holdProblem({ by: "me", manages: true, holderId: "a", to: null }), null);
});
