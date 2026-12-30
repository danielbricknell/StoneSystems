import assert from "node:assert/strict";
import { test } from "node:test";
import { methodHere } from "./payment-methods";

test("a QuickBooks payment method becomes one of ours", () => {
  const here = ["Cash", "Check", "Credit card", "Cash App", "Other"];
  const visa = { Name: "Visa", Type: "CREDIT_CARD" };
  assert.equal(methodHere({ Name: "check ", Type: "NON_CREDIT_CARD" }, here), "Check");
  assert.equal(methodHere(visa, here), "Credit card");
  assert.equal(methodHere(visa, ["Visa", ...here]), "Visa");
  assert.equal(methodHere(visa, ["Credit/debit card", "Other"]), "Credit/debit card");
  assert.equal(methodHere(visa, ["Cash", "Other"]), "Other");
  assert.equal(methodHere({ Name: "Money order", Type: "NON_CREDIT_CARD" }, here), "Other");
  assert.equal(methodHere(undefined, here), "Other");
  assert.equal(methodHere(undefined, ["Cash"]), "Cash");
});
