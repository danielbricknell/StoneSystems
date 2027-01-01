// Sending an email, with the service's answer made up. Needs an empty database
// of its own: TEST_DATABASE_URL (never a real one). Skipped without it.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

test("an email goes out once, only to who it may, and is kept with how it went", { skip: !url }, async () => {
  const [{ prisma }, { sendEmail }] = await Promise.all([import("./prisma"), import("./email")]);
  const calls: { to: string[]; reply_to?: string }[] = [];
  let answer = () => new Response(JSON.stringify({ id: "provider-1" }), { status: 200 });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    calls.push(JSON.parse(String(init?.body)));
    return answer();
  };
  const key = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = "test";
  try {
    const allow = (mode: string) => {
      const value = { mode, testAddresses: ["me@example.test"], from: "office@example.test", replyTo: null };
      return prisma.appSetting.upsert({ where: { key: "email.sending" }, create: { key: "email.sending", value }, update: { value } });
    };
    const customer = await prisma.customer.create({ data: { name: "Customer" } });
    const depot = await prisma.depot.findFirst() ?? await prisma.depot.create({ data: { name: "Office", type: "office" } });
    const role = await prisma.role.findFirst() ?? await prisma.role.create({ data: { name: "Role", permissions: {} } });
    const user = await prisma.user.create({ data: { fullName: "Person", email: `${randomUUID()}@example.test`, roleId: role.id, depotId: depot.id } });
    const quote = await prisma.quote.create({ data: { customerId: customer.id, createdBy: user.id } });
    const email = (to: string, by: string | null = user.id) => ({
      id: randomUUID(), kind: "quote" as const, customerId: customer.id, quoteId: quote.id, to: [to], replyTo: "r@example.test", subject: "S", message: "M", sentById: by,
    });
    const kept = (id: string) => prisma.sentEmail.findUnique({ where: { id } });

    // Off is the default: nothing leaves.
    await prisma.appSetting.deleteMany({ where: { key: "email.sending" } });
    assert.equal((await sendEmail(email("me@example.test"))).ok, false);
    await allow("test");
    assert.equal((await sendEmail(email("customer@example.test"))).ok, false);
    const automatic = email("customer@example.test", null);
    await sendEmail(automatic);
    assert.equal((await kept(automatic.id))?.status, "failed");
    assert.equal(calls.length, 0);

    const good = email("me@example.test");
    const both = await Promise.all([sendEmail(good), sendEmail(good)]);
    assert.ok(both.every((result) => result.ok));
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.reply_to, "r@example.test");
    assert.deepEqual([(await kept(good.id))?.status, (await kept(good.id))?.providerId], ["sent", "provider-1"]);

    answer = () => { throw new Error("no connection"); };
    const lost = email("me@example.test");
    assert.equal((await sendEmail(lost)).ok, false);
    assert.equal((await kept(lost.id))?.status, "failed");

    // The list of emails outlives the quote.
    await prisma.quote.delete({ where: { id: quote.id } });
    assert.equal((await kept(good.id))?.quoteId, null);
  } finally {
    globalThis.fetch = realFetch;
    if (key === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = key;
    await prisma.$disconnect();
  }
});
