// Run: npx tsx --test lib/*.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { sortNeeds, type Status, type Urgency } from "./needs";
import { isLow, readCount, restockFor, supplyName } from "./supplies";

test("a count is a whole number from 0", () => {
  assert.equal(readCount(" 12 "), 12);
  assert.equal(readCount("0"), 0);
  for (const bad of ["", null, "-1", "1.5", "two", "123456"]) assert.equal(readCount(bad), null, String(bad));
});

test("low is fewer than the alert level, and asks for enough to reach it", () => {
  assert.equal(isLow({ count: 4, alertBelow: 5 }), true);
  assert.equal(isLow({ count: 5, alertBelow: 5 }), false);
  assert.equal(isLow({ count: 0, alertBelow: 0 }), false);
  assert.deepEqual(restockFor({ count: 2, alertBelow: 5 }), { quantity: 3, urgency: "week" });
  assert.deepEqual(restockFor({ count: 0, alertBelow: 5 }), { quantity: 5, urgency: "urgent" });
});

test("a supply shows its item's name, or what was typed", () => {
  assert.equal(supplyName({ name: "Old name", item: { name: "New name" } }), "New name");
  assert.equal(supplyName({ name: "Typed", item: null }), "Typed");
  assert.equal(supplyName({ name: "Anchors", item: { name: "Anchors (deleted)" } }), "Anchors");
});

test("needs: open first, most urgent, then newest; closed ones by date only", () => {
  const need = (id: string, status: Status, urgency: Urgency, day: number) => ({ id, status, urgency, createdAt: new Date(Date.UTC(2027, 0, day)) });
  const sorted = sortNeeds([
    need("closed old", "done", "urgent", 1),
    need("closed new", "declined", "whenever", 9),
    need("whenever", "requested", "whenever", 8),
    need("urgent old", "ordered", "urgent", 2),
    need("urgent new", "requested", "urgent", 3),
    need("week", "ready", "week", 7),
  ]);
  assert.deepEqual(sorted.map((n) => n.id), ["urgent new", "urgent old", "week", "whenever", "closed new", "closed old"]);
});
