import assert from "node:assert/strict";
import { test } from "node:test";
import { emailBody, emailProblem, fillText, parseAddresses } from "./email-rules";
import type { EmailSettings } from "./settings";

const settings = (over: Partial<EmailSettings>): EmailSettings => ({ mode: "on", testAddresses: [], from: "office@example.test", replyTo: null, ...over });

test("addresses: split, without repeats, and none at all when one is wrong", () => {
  assert.deepEqual(parseAddresses(" a@x.com, B@y.com;a@X.com "), ["a@x.com", "B@y.com"]);
  assert.deepEqual(parseAddresses(""), []);
  for (const bad of ["a@x", "a b@x.com, c", "a@x.com\r\nBcc: z@z.com", "<a@x.com>", "@x.com"]) assert.equal(parseAddresses(bad), null, bad);
});

test("nothing can be sent while it's off, without a sender or without a key", () => {
  const to = ["a@x.com"];
  assert.match(emailProblem(settings({ mode: "off" }), true, to)!, /turned off/);
  assert.match(emailProblem(settings({ from: "" }), true, to)!, /address emails come from/);
  assert.match(emailProblem(settings({}), false, to)!, /isn't connected/);
  assert.match(emailProblem(settings({}), true, [])!, /Add an email address/);
  assert.equal(emailProblem(settings({}), true, to), null);
});

test("while testing every recipient has to be a test address", () => {
  const testing = settings({ mode: "test", testAddresses: ["Me@x.com"] });
  assert.equal(emailProblem(testing, true, ["me@x.com"]), null);
  assert.match(emailProblem(testing, true, ["me@x.com", "customer@y.com"])!, /customer@y\.com isn't one/);
  assert.ok(emailProblem(settings({ mode: "test" }), true, ["me@x.com"]));
});

test("texts: known names are filled in once, others stay", () => {
  assert.equal(fillText("Hi {{NAME}}, {{ TOTAL }} {{OTHER}} {{toString}}", { NAME: "{{TOTAL}}", TOTAL: "$1" }), "Hi {{TOTAL}}, $1 {{OTHER}} {{toString}}");
});

test("what people typed can't put anything else in the email", () => {
  const { html, text } = emailBody({ company: "A & B", message: "<b>Hi</b>\nthere\n\nBye", button: { label: "View", url: "https://x.test/?a=1&b=2" }, footer: ["A"] });
  assert.ok(html.includes("&lt;b&gt;Hi&lt;/b&gt;<br>there</p>"));
  assert.ok(html.includes("A &amp; B") && html.includes('href="https://x.test/?a=1&amp;b=2"'));
  assert.ok(text.includes("View: https://x.test/?a=1&b=2"));
});
