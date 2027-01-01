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
  const { html, text } = emailBody({
    company: { name: "A & B", phone: "555", email: "a@x.test", website: "", street1: "1 <St>", street2: "", city: "Town", state: "NC", zip: "1" },
    logoUrl: "https://x.test/logo.png",
    heading: "<i>Quote</i>",
    message: "<b>Hi</b>\nthere\n\nBye",
    button: { label: "View", url: "https://x.test/?a=1&b=2" },
  });
  assert.ok(html.includes("&lt;b&gt;Hi&lt;/b&gt;<br>there</p>"));
  assert.ok(html.includes("A &amp; B") && html.includes('href="https://x.test/?a=1&amp;b=2"'));
  assert.ok(html.includes("&lt;i&gt;Quote&lt;/i&gt;</h1>") && html.includes('src="https://x.test/logo.png" alt="A &amp; B"'));
  assert.ok(html.includes("555<br>") && html.includes("1 &lt;St&gt;<br>Town, NC 1"));
  assert.ok(text.startsWith("<i>Quote</i>\n\n") && text.endsWith("A & B\n555\na@x.test\n1 <St>\nTown, NC 1"));
  assert.ok(text.includes("View: https://x.test/?a=1&b=2"));
});
