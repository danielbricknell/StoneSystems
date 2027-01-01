// The email about urgent requests, with the service's answer made up. Needs a
// throwaway database in TEST_DATABASE_URL (see job-billing.test.ts).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { requestLines } from "./needs";
import { PRESETS } from "./permission-rules";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED = url;

test("a request reads as what, how many, what for and the notes", () => {
  const need = { what: "Ladder", quantity: 2, type: "Tool", restock: false, depot: null, notes: "8 ft" };
  assert.equal(requestLines(need), "Ladder\nQuantity: 2 · Tool\n8 ft");
  assert.equal(requestLines({ ...need, quantity: null, type: null, restock: true, depot: { name: "Van" }, notes: null }), "Ladder\nTruck restock · Van");
});

test("urgent requests go to managers in one email, and never stop a request", { skip: !url }, async () => {
  const [{ prisma }, { emailUrgentNeeds }, { addNeed }] = await Promise.all([import("./prisma"), import("./need-alerts"), import("./need-records")]);
  const calls: { to: string[]; reply_to?: string; subject: string; text: string }[] = [];
  const realFetch = globalThis.fetch;
  let works = true;
  globalThis.fetch = async (_url, init) => {
    if (!works) throw new Error("no connection");
    calls.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ id: "p" }), { status: 200 });
  };
  const key = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = "test";
  const set = (name: string, value: object) => prisma.appSetting.upsert({ where: { key: name }, create: { key: name, value }, update: { value } });
  const mode = (to: string, testAddresses: string[] = []) => set("email.sending", { mode: to, testAddresses, from: "office@example.test", replyTo: null });
  try {
    const role = await prisma.role.create({ data: { name: "Alerts", permissions: {} } });
    const depot = await prisma.depot.create({ data: { name: "Alerts office" } });
    const person = (fullName: string, permissions: object, active = true) =>
      prisma.user.create({ data: { fullName, active, email: `${randomUUID()}@example.test`, roleId: role.id, depotId: depot.id, permissions } });
    const crew = await person("Crew", PRESETS.fieldCrew);
    const one = await person("One", PRESETS.manager);
    const two = await person("Two", PRESETS.manager);
    const gone = await person("Gone", PRESETS.manager, false);
    const mine = [crew, one, two, gone].map(({ email }) => email);
    const ask = async (userId: string, what: string, urgency: "urgent" | "week" = "urgent") => {
      const added = await addNeed(userId, { what, type: "Tool", quantity: 1, urgency, notes: null });
      assert.ok("id" in added && added.id);
      return added.id;
    };
    const send = (...ids: string[]) => emailUrgentNeeds(ids, "https://app.test");
    const alert = async (id: string) => (await prisma.need.findUniqueOrThrow({ where: { id }, include: { alertEmail: true } })).alertEmail;
    const sentTo = () => calls.at(-1)!.to.filter((address) => mine.includes(address)).sort();
    await set("hub.urgentEmailSkip", []);

    // Several at once are one email; one that isn't urgent stays out of it.
    await mode("on");
    const ids = [await ask(crew.id, "Saw"), await ask(crew.id, "Bolts"), await ask(crew.id, "Gloves", "week")];
    await send(...ids);
    assert.equal(calls.length, 1);
    assert.deepEqual(sentTo(), [one.email, two.email].sort());
    assert.equal(calls[0]!.reply_to, crew.email);
    assert.equal(calls[0]!.subject, "Urgent request from Crew");
    assert.match(calls[0]!.text, /^Urgent request\n/);
    assert.match(calls[0]!.text, /Bolts\nQuantity: 1 · Tool\n\nSaw[\s\S]*https:\/\/app\.test\/hub\/team-needs/);
    assert.doesNotMatch(calls[0]!.text, /Gloves/);
    assert.deepEqual([(await alert(ids[0]!))?.status, (await alert(ids[2]!))], ["sent", null]);

    // Sent again after the answer got lost: one request. Changed meanwhile: another one.
    const again = { what: "Vise", type: "Tool", quantity: 1, urgency: "urgent" as const, notes: null };
    const same = randomUUID();
    assert.deepEqual(await addNeed(crew.id, again, same), { id: same });
    assert.deepEqual(await addNeed(crew.id, again, same), { id: null });
    const changed = await addNeed(crew.id, { ...again, quantity: 2 }, same);
    assert.ok("id" in changed && changed.id && changed.id !== same);

    // Not about your own, and not to who doesn't want them.
    await send(await ask(one.id, "Drill"));
    assert.deepEqual(sentTo(), [two.email]);
    await set("hub.urgentEmailSkip", [two.id]);
    await send(await ask(crew.id, "Tape"));
    assert.deepEqual(sentTo(), [one.email]);
    await set("hub.urgentEmailSkip", []);

    // A subject is one line, whatever is put in it.
    await set("email.urgentNeed", { subject: "Urgent: {{REQUESTS}}", message: "M" });
    await send(await ask(crew.id, "Chalk"));
    assert.equal(calls.at(-1)!.subject, "Urgent: Chalk Quantity: 1 · Tool");

    // While testing, only the test addresses, without losing the alert for them.
    await mode("test", [two.email]);
    await send(await ask(crew.id, "Rope"));
    assert.deepEqual(calls.at(-1)!.to, [two.email]);

    // It didn't go out: the request stays and says why.
    const before = calls.length;
    await mode("off");
    const off = await ask(crew.id, "Lamp");
    await send(off);
    assert.match((await alert(off))!.error!, /turned off/);
    await mode("on");
    works = false;
    const lost = await ask(crew.id, "Hose");
    await send(lost);
    assert.equal((await alert(lost))?.status, "failed");
    assert.equal(calls.length, before);
  } finally {
    globalThis.fetch = realFetch;
    if (key === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = key;
    await prisma.appSetting.deleteMany({ where: { key: { in: ["email.sending", "email.urgentNeed", "hub.urgentEmailSkip"] } } });
    await prisma.$disconnect();
  }
});
