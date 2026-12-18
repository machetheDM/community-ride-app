import { recordAuditStrict, type AuditWriter } from "./audit";
import { REMINDER_RULE, decideReminder, reminderMessage, saClock, type ReminderDecision, type ReminderRule } from "./habits";
import type { PrismaClient } from "./generated/prisma/index";

/**
 * The "did you forget to order?" job (`@ride/db/remind`; backlog R5).
 *
 * Runs every 15 minutes between 06:00 and 20:00 (the schedule is PLANNED; see
 * docs/ai/customer-intelligence-plan.md). Each run:
 *
 * 1. Takes only customers who gave marketing consent (POPIA s69), are active and
 *    have a push token. Nobody else is even read.
 * 2. Reads when each of them ordered over the last four weeks and today. Never
 *    what, where, or for how much: the job's role cannot see those columns
 *    (migration 9e_customer_intelligence, role ride_remind).
 * 3. Asks the rule (`decideReminder`).
 * 4. Claims the day with an `OrderReminder` row first. The unique key on
 *    (customer, day) means a second run, or two at once, cannot remind twice.
 * 5. Sends the push through the injected `send`, then marks the row `pushed`.
 * 6. Writes one `marketing.reminder.run` audit row with the counts.
 *
 * Off unless `REMINDERS_ENABLED=true` (the script checks it), and the push service
 * itself sends nothing without a token.
 */

export const REMIND_AUDIT_ACTION = "marketing.reminder.run";

export type SendPush = (token: string, title: string, body: string, data: Record<string, unknown>) => Promise<number>;

type Db = Pick<PrismaClient, "user" | "order" | "orderReminder"> & AuditWriter;

export interface RemindResult {
  considered: number;
  sent: number;
  pushed: number;
  skipped: Record<string, number>;
}

/** Midnight UTC of the South African day, which is what a `DATE` column stores. */
function dateOf(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

export async function runOrderReminders(
  db: Db,
  send: SendPush,
  options: { now?: Date; rule?: ReminderRule; batchSize?: number } = {}
): Promise<RemindResult> {
  const now = options.now ?? new Date();
  const rule = options.rule ?? REMINDER_RULE;
  const batchSize = options.batchSize ?? 500;
  const today = saClock(now).day;
  const since = new Date(now.getTime() - (rule.lookbackWeeks * 7 + 1) * 24 * 60 * 60_000);

  const result: RemindResult = { considered: 0, sent: 0, pushed: 0, skipped: {} };
  const skip = (reason: string) => {
    result.skipped[reason] = (result.skipped[reason] ?? 0) + 1;
  };

  let cursor: string | undefined;
  for (;;) {
    const customers = await db.user.findMany({
      where: {
        role: "CUSTOMER",
        isActive: true,
        marketingConsentAt: { not: null, lte: now },
        pushToken: { not: null },
      },
      select: { id: true, pushToken: true, marketingConsentAt: true },
      orderBy: { id: "asc" },
      take: batchSize,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (customers.length === 0) break;
    cursor = customers[customers.length - 1]!.id;

    const ids = customers.map((c) => c.id);
    const orders = await db.order.findMany({
      where: { customerId: { in: ids }, createdAt: { gte: since, lte: now }, status: { not: "CANCELLED" } },
      select: { customerId: true, createdAt: true },
    });
    const reminded = await db.orderReminder.findMany({
      where: { userId: { in: ids }, localDate: dateOf(today) },
      select: { userId: true },
    });
    const remindedSet = new Set(reminded.map((r) => r.userId));
    const byCustomer = new Map<string, Date[]>();
    for (const o of orders) {
      if (!byCustomer.has(o.customerId)) byCustomer.set(o.customerId, []);
      byCustomer.get(o.customerId)!.push(o.createdAt);
    }

    for (const c of customers) {
      result.considered++;
      const decision: ReminderDecision = decideReminder(
        {
          now,
          orderTimes: byCustomer.get(c.id) ?? [],
          consented: c.marketingConsentAt !== null,
          remindedToday: remindedSet.has(c.id),
        },
        rule
      );
      if (!decision.send) {
        skip(decision.reason);
        continue;
      }

      // Claim the day before sending: the database, not this loop, says "once a day".
      let reminderId: string;
      try {
        const row = await db.orderReminder.create({
          data: {
            userId: c.id,
            localDate: dateOf(today),
            habitMinute: decision.habit.minute,
            matchedDays: decision.habit.matchedDays,
            rule: decision.rule,
          },
          select: { id: true },
        });
        reminderId = row.id;
      } catch (error) {
        if (isUniqueViolation(error)) {
          skip("already-reminded");
          continue;
        }
        throw error;
      }
      result.sent++;

      const { title, body } = reminderMessage(decision.habit);
      const accepted = c.pushToken ? await send(c.pushToken, title, body, { type: "order-reminder", reminderId }) : 0;
      if (accepted > 0) {
        await db.orderReminder.updateMany({ where: { id: reminderId }, data: { pushed: true } });
        result.pushed++;
      }
    }

    if (customers.length < batchSize) break;
  }

  await recordAuditStrict(db, {
    actorUserId: null,
    actorRole: "system",
    action: REMIND_AUDIT_ACTION,
    entityType: "OrderReminder",
    entityId: null,
    detail: { ...result, skipped: { ...result.skipped }, rule: rule.version, day: today },
  });

  return result;
}
