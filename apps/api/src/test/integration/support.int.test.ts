import { randomBytes } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "@jest/globals";
import { decryptField } from "@ride/db/crypto";
import { POST as ask } from "@/app/api/support/ask/route";
import { GET as myTickets, POST as openTicket } from "@/app/api/support/tickets/route";
import { POST as addMessage } from "@/app/api/support/tickets/[id]/messages/route";
import { __resetRateLimitStore } from "@/lib/rate-limit";
import { MAX_OPEN_TICKETS } from "@/lib/support";
import { auditRows, call, createDriver, createUser, data, prisma, request, type TestUser } from "./helpers";

/**
 * The support chat against a real Postgres, its routes running as `ride_api` (ADR 0013):
 * only APPROVED articles for the caller's audience ever come back, word for word; a
 * question becomes a ticket only when the person sends it; tickets are the owner's
 * alone, stored encrypted, and audited.
 */

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(() => __resetRateLimitStore());

/** A word no other article in the database contains, so retrieval here is about this test's rows only. */
const word = () => `zq${randomBytes(4).toString("hex")}`;

async function article(status: "DRAFT" | "APPROVED", audience: "CUSTOMER" | "OPERATOR" | "BOTH", key: string) {
  const admin = await createUser("ADMIN");
  return prisma.helpArticle.create({
    data: {
      slug: `test-${key}`,
      title: `About ${key}`,
      body: `Everything about ${key}, exactly as approved.`,
      examples: [`What is ${key}?`],
      audience,
      status,
      createdById: admin.userId,
      ...(status === "APPROVED" ? { approvedById: admin.userId, approvedAt: new Date() } : {}),
    },
  });
}

const askAs = (user: TestUser, question: string) => call(ask, request("POST", "/api/support/ask", { user, body: { question } }));
const open = (user: TestUser, body: Record<string, unknown>) => call(openTicket, request("POST", "/api/support/tickets", { user, body }));
const list = async (user: TestUser) => (await call(myTickets, request("GET", "/api/support/tickets", { user }))).body.data as Record<string, unknown>[];
const reply = (user: TestUser, id: string, message: string) =>
  call(addMessage, request("POST", `/api/support/tickets/${id}/messages`, { user, body: { message } }), { id });

describe("asking", () => {
  it("answers with an approved article, word for word", async () => {
    const key = word();
    const a = await article("APPROVED", "BOTH", key);
    const customer = await createUser();
    const res = await askAs(customer, `what is ${key}`);
    expect(res.status).toBe(200);
    expect(data(res)).toMatchObject({ kind: "answer", article: { id: a.id, title: a.title, body: a.body } });
  });

  it("never returns a DRAFT article, even to a question that is its own example", async () => {
    const key = word();
    const draft = await article("DRAFT", "BOTH", key);
    const customer = await createUser();
    const res = await askAs(customer, `What is ${key}?`);
    expect(res.status).toBe(200);
    expect(data(res).kind).toBe("handover");
    expect(res.text).not.toContain(draft.id);
    expect(res.text).not.toContain(draft.body);
  });

  it("stops returning an article the moment it goes back to draft", async () => {
    const key = word();
    const a = await article("APPROVED", "BOTH", key);
    const customer = await createUser();
    expect(data(await askAs(customer, `what is ${key}`)).kind).toBe("answer");
    await prisma.helpArticle.update({ where: { id: a.id }, data: { status: "DRAFT", approvedById: null, approvedAt: null } });
    expect(data(await askAs(customer, `what is ${key}`)).kind).toBe("handover");
  });

  it("shows operators' articles to operators only", async () => {
    const key = word();
    await article("APPROVED", "OPERATOR", key);
    const customer = await createUser();
    const driver = await createDriver();
    expect(data(await askAs(customer, `what is ${key}`)).kind).toBe("handover");
    expect(data(await askAs(driver, `what is ${key}`)).kind).toBe("answer");
  });

  it("hands over when the person asks for a person", async () => {
    const customer = await createUser();
    expect(data(await askAs(customer, "can I talk to a real person"))).toEqual({ kind: "handover", reason: "asked_for_person" });
  });

  it("does not store the question", async () => {
    const customer = await createUser();
    const before = await prisma.supportMessage.count();
    await askAs(customer, "my secret question about nothing");
    expect(await prisma.supportMessage.count()).toBe(before);
    expect(await prisma.supportTicket.count({ where: { userId: customer.userId } })).toBe(0);
  });

  it("is for the apps' users only, signed in, and limited per account", async () => {
    expect((await call(ask, request("POST", "/api/support/ask", { body: { question: "pay" } }))).status).toBe(401);
    expect((await askAs(await createUser("ADMIN"), "pay")).status).toBe(403);
    expect((await askAs(await createUser("MERCHANT"), "pay")).status).toBe(403);

    const customer = await createUser();
    for (let i = 0; i < 20; i++) expect((await askAs(customer, "how do i pay")).status).toBe(200);
    expect((await askAs(customer, "how do i pay")).status).toBe(429);
    // Another account is not held up by the first one's limit.
    expect((await askAs(await createUser(), "how do i pay")).status).toBe(200);
  });

  it("refuses an account that has been deactivated since its token was issued", async () => {
    const customer = await createUser();
    await prisma.user.update({ where: { id: customer.userId }, data: { isActive: false } });
    expect((await askAs(customer, "how do i pay")).status).toBe(401);
  });
});

describe("tickets", () => {
  it("opens one at the person's request, stores the words encrypted, and audits it", async () => {
    const key = word();
    const shown = await article("APPROVED", "BOTH", key);
    const customer = await createUser();
    const res = await open(customer, { message: "My order never came, number 4471", articleId: shown.id });
    expect(res.status).toBe(201);
    const ticket = data(res) as { id: string; status: string; messages: { from: string; text: string; shownArticle: string }[] };
    expect(ticket.status).toBe("OPEN");
    expect(ticket.messages).toEqual([expect.objectContaining({ from: "you", text: "My order never came, number 4471", shownArticle: shown.title })]);

    const stored = await prisma.supportMessage.findFirstOrThrow({ where: { ticketId: ticket.id } });
    expect(stored.bodyEnc).not.toContain("4471");
    expect(decryptField(stored.bodyEnc)).toBe("My order never came, number 4471");
    expect((await auditRows(ticket.id)).map((r) => r.action)).toEqual(["support.ticket.open"]);
  });

  it("keeps the shown article only if the person could have been shown it", async () => {
    const draft = await article("DRAFT", "BOTH", word());
    const forOperators = await article("APPROVED", "OPERATOR", word());
    const customer = await createUser();
    const a = data(await open(customer, { message: "help one", articleId: draft.id })) as { id: string };
    const b = data(await open(customer, { message: "help two", articleId: forOperators.id })) as { id: string };
    const rows = await prisma.supportMessage.findMany({ where: { ticketId: { in: [a.id, b.id] } } });
    expect(rows.map((r) => r.articleId)).toEqual([null, null]);
  });

  it("lists only the caller's own tickets", async () => {
    const mine = await createUser();
    const theirs = await createUser();
    const t = data(await open(theirs, { message: "a private matter" })) as { id: string };
    expect((await list(mine)).map((x) => x.id)).not.toContain(t.id);
    expect((await list(theirs)).map((x) => x.id)).toContain(t.id);
  });

  it("refuses a reply to someone else's ticket with the same 404 as a missing one, and audits the attempt", async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const t = data(await open(owner, { message: "a private matter" })) as { id: string };
    const res = await reply(stranger, t.id, "let me in");
    expect(res.status).toBe(404);
    expect((await reply(stranger, "no-such-ticket", "let me in")).status).toBe(404);
    expect((await auditRows(t.id)).map((r) => r.action)).toContain("support.ticket.user_reply.refused");
    expect(await prisma.supportMessage.count({ where: { ticketId: t.id } })).toBe(1);
  });

  it("runs the whole exchange: our team answers, the person replies, then it is closed", async () => {
    const customer = await createUser();
    const admin = await createUser("ADMIN");
    const t = data(await open(customer, { message: "Where is my refund?" })) as { id: string };

    // The portal's answer (help-actions.ts replyToTicket), as the schema owner here.
    const { encryptField } = await import("@ride/db/crypto");
    await prisma.supportTicket.update({ where: { id: t.id }, data: { status: "ANSWERED" } });
    await prisma.supportMessage.create({ data: { ticketId: t.id, author: "STAFF", authorUserId: admin.userId, bodyEnc: encryptField("We pay no refunds: cash goes to the driver.") } });

    const answered = (await list(customer)).find((x) => x.id === t.id) as { status: string; messages: { from: string; text: string }[] };
    expect(answered.status).toBe("ANSWERED");
    expect(answered.messages.map((m) => m.from)).toEqual(["you", "team"]);
    expect(JSON.stringify(answered)).not.toContain(admin.userId);

    const back = await reply(customer, t.id, "Thanks, and the driver?");
    expect(back.status).toBe(201);
    expect(data(back).status).toBe("OPEN");

    await prisma.supportTicket.update({ where: { id: t.id }, data: { status: "CLOSED", closedAt: new Date(), closedById: admin.userId } });
    const closed = await reply(customer, t.id, "one more thing");
    expect(closed.status).toBe(409);
    expect((await auditRows(t.id)).map((r) => r.action)).toEqual(["support.ticket.open", "support.ticket.user_reply", "support.ticket.user_reply.refused"]);
  });

  it(`allows ${MAX_OPEN_TICKETS} open tickets at a time`, async () => {
    const customer = await createUser();
    for (let i = 0; i < MAX_OPEN_TICKETS; i++) expect((await open(customer, { message: `question ${i}` })).status).toBe(201);
    expect((await open(customer, { message: "one too many" })).status).toBe(409);
  });

  it("refuses an empty or oversized message", async () => {
    const customer = await createUser();
    expect((await open(customer, { message: " " })).status).toBe(400);
    expect((await open(customer, { message: "x".repeat(1001) })).status).toBe(400);
  });
});
