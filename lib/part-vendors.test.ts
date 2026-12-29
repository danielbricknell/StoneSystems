// Run: npx tsx --test lib/*.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultAfterRemoving, readPrice, websiteHref } from "./part-vendors";

test("prices are read as people type them", () => {
  assert.equal(readPrice("42.5"), 42.5);
  assert.equal(readPrice(" $1,234.50 "), 1234.5);
  assert.equal(readPrice("0"), 0);
  assert.equal(readPrice("19.999"), 20);
  assert.equal(readPrice(null), null);
  assert.equal(readPrice("  "), null);
});

test("prices that aren't prices are refused", () => {
  for (const bad of ["-5", "abc", "12 each", "1e5", "$", "10000000000", "4,2.50"]) {
    assert.equal(readPrice(bad), "invalid", bad);
  }
});

test("taking off the default vendor passes it to the one added earliest", () => {
  const link = (id: string, day: number, isDefault = false, active = true) => ({
    id,
    isDefault,
    active,
    createdAt: new Date(Date.UTC(2026, 11, day)),
  });
  const links = [link("c", 3), link("a", 1, true), link("b", 2), link("off", 1, false, false)];
  assert.equal(defaultAfterRemoving(links, "a"), "b");
  assert.equal(defaultAfterRemoving(links, "c"), "a");
  assert.equal(defaultAfterRemoving([link("a", 1, true)], "a"), null);
});

test("only web addresses become links", () => {
  assert.equal(websiteHref("abcsupply.com/raleigh"), "https://abcsupply.com/raleigh");
  assert.equal(websiteHref("http://abcsupply.com"), "http://abcsupply.com/");
  assert.equal(websiteHref("javascript:alert(1)"), null);
  assert.equal(websiteHref("ask Jane"), null);
  assert.equal(websiteHref(null), null);
});
