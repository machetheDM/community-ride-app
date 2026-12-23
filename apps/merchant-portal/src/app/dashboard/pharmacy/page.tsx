import { CheckCircle2, Lock, Pill } from "lucide-react";
import type { Prisma } from "@ride/db";
import { blockedWith } from "@ride/db/blocks";
import { MESSAGES_CLOSED, readSealed } from "@ride/db/errand-ops";
import {
  ERRAND_CLOSE_REASONS,
  PHARMACY_DECLINE_REASONS,
  customerWaits,
  depositReference,
  isErrandCloseReason,
  pharmacyTasks,
  type PharmacyTask,
} from "@ride/db/errands";
import { CATEGORIES_BY_ABOUT, type ReportCategoryName } from "@ride/db/reports";
import { TERMS_DRAFT, TERMS_VERSION, hasAcceptedTerms } from "@ride/db/terms";
import { prisma } from "@/lib/prisma";
import { requireMerchant } from "@/lib/session";
import { deskFacts, deskSelect } from "@/lib/pharmacy-desk";
import { publicBase } from "@/lib/post-drafts";
import { waited } from "@/lib/store-figures";
import {
  acceptTermsAction,
  checkScriptAction,
  confirmBalanceAction,
  confirmDepositAction,
  declineAction,
  quoteAction,
  recordCallAction,
  requireCallAction,
  replyAction,
  reportCustomerAction,
  savePharmacyAccountAction,
  sealAction,
} from "@/lib/errand-actions";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ActionForm } from "@/components/ActionForm";
import { AutoRefresh } from "@/components/AutoRefresh";
import { CallCustomer } from "@/components/CallCustomer";

export const metadata = { title: "Pharmacy orders" };
export const dynamic = "force-dynamic";

const STATE: Record<string, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" }> = {
  REQUESTED: { label: "New order", variant: "info" },
  ACCEPTED: { label: "Waiting for deposit", variant: "info" },
  DEPOSIT_CONFIRMED: { label: "Deposit paid", variant: "info" },
  PACKED: { label: "Sealed, with a rider", variant: "info" },
  DELIVERED: { label: "Delivered", variant: "success" },
  CANCELLED: { label: "Cancelled", variant: "default" },
  DECLINED: { label: "Declined", variant: "default" },
};

/** The pharmacist's next step, as a button's worth of words. */
const TASK: Record<PharmacyTask, { badge: string; todo: string }> = {
  REPLY: { badge: "Reply needed", todo: "Answer the customer's question." },
  CALL: { badge: "Call the customer", todo: "Speak to the customer, then record that you have." },
  CHECK_SCRIPT: { badge: "Check the prescription", todo: "Open the prescription and check it." },
  PRICE: { badge: "To price", todo: "Approve the order and send your price, or decline it." },
  FIND_DEPOSIT: { badge: "Look for the deposit", todo: "Once the deposit is in your account, confirm it. Do not prepare the order before that." },
  SEAL: { badge: "Prepare and seal", todo: "Pack the medicine, put the slip inside, seal it, then call a rider." },
  FIND_REST: { badge: "Look for the rest", todo: "Once the rest is in your account, confirm it." },
};

/** What a pharmacist may report a customer for, in their words. */
const REPORT_REASONS: Partial<Record<ReportCategoryName, string>> = {
  THREAT_OR_VIOLENCE: "Threat or violence",
  HARASSMENT: "Harassment",
  OFFENSIVE_MESSAGE: "Offensive or unwanted message",
  PAYMENT_DISPUTE: "Payment",
  OTHER: "Something else",
};

const orderSelect = {
  ...deskSelect,
  id: true,
  requestEnc: true,
  goodsEstimate: true,
  depositDue: true,
  serviceFee: true,
  deliveryFee: true,
  deliveryAddress: true,
  declineReason: true,
  closeReason: true,
  depositReturnDue: true,
  createdAt: true,
  customer: { select: { name: true } },
  messages: { orderBy: { createdAt: "asc" }, select: { id: true, author: true, bodyEnc: true, createdAt: true } },
} satisfies Prisma.ErrandSelect;
type PharmacyOrder = Prisma.ErrandGetPayload<{ select: typeof orderSelect }>;

const FINISHED = ["DELIVERED", "CANCELLED", "DECLINED"] as const;
const isFinished = (status: string) => (FINISHED as readonly string[]).includes(status);
const clock = (at: Date) => at.toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", weekday: "short", hour: "2-digit", minute: "2-digit" });

/**
 * The partner pharmacy's desk (backlog R10, ADR 0017): the customers waiting first, each order
 * with its conversation and reply box beside the next step. Each order's text and messages are
 * health data (POPIA s26): decrypted here for this pharmacy alone, never shown to an admin or
 * a rider. Every question is answered by the pharmacist; no model writes a reply.
 */
export default async function PharmacyPage() {
  const session = await requireMerchant();
  const pharmacy = await prisma.store.findFirst({ where: { merchantId: session.merchantId, isPharmacy: true }, select: { name: true } });
  if (!pharmacy) {
    return (
      <div className="px-4 py-6 sm:px-6 lg:p-8 page-enter">
        <PageHeader title="Pharmacy orders" subtitle="Only the partner pharmacy receives medicine orders." />
        <EmptyState title="Not a pharmacy" description="This store is not set up as the partner pharmacy." icon={<Pill size={28} className="text-subtle" />} />
      </div>
    );
  }

  const mine = { kind: "PHARMACY" as const, payeeUserId: session.userId };
  const [agreed, closed, account, open, finished] = await Promise.all([
    hasAcceptedTerms(prisma, session.userId),
    blockedWith(prisma, session.userId),
    prisma.payeeAccount.findUnique({ where: { userId: session.userId }, select: { last4: true } }),
    // Every open order: one still waiting must never fall off the end of a list.
    prisma.errand.findMany({ where: { ...mine, status: { notIn: [...FINISHED] } }, orderBy: { createdAt: "asc" }, select: orderSelect }),
    prisma.errand.findMany({ where: { ...mine, status: { in: [...FINISHED] } }, orderBy: { createdAt: "desc" }, take: 15, select: orderSelect }),
  ]);

  const now = new Date();
  const desk = [...open, ...finished].map((e) => {
    const last = e.messages.at(-1);
    const tasks = pharmacyTasks(deskFacts(e, last?.author ?? null, closed));
    return { e, tasks, since: last?.author === "CUSTOMER" ? last.createdAt : e.createdAt };
  });
  const byWait = (a: { since: Date }, b: { since: Date }) => a.since.getTime() - b.since.getTime();
  const waiting = desk.filter((d) => customerWaits(d.tasks)).sort(byWait);
  const groups = [
    { key: "waiting", title: "Waiting for you", orders: waiting },
    { key: "others", title: "Waiting for the customer or the rider", orders: desk.filter((d) => !customerWaits(d.tasks) && !isFinished(d.e.status)) },
    { key: "finished", title: "Finished", orders: desk.filter((d) => isFinished(d.e.status)) },
  ].filter((g) => g.orders.length > 0);

  const bank = (
    <Card key="account" surface="warm">
      <h2 className="text-base font-semibold text-ink mb-1 flex items-center gap-2">
        <Lock size={18} aria-hidden /> Your bank account
      </h2>
      <p className="text-sm text-muted mb-4">
        {account ? `Saved, ending ${account.last4}. ` : "Not saved yet: you cannot price an order until it is. "}
        Shown only to a customer whose order you have priced, until you record the rest as paid. Kept encrypted.
      </p>
      <ActionForm
        action={savePharmacyAccountAction}
        submitLabel={account ? "Replace account" : "Save account"}
        submitVariant={account ? "quiet" : "primary"}
        fields={[
          { name: "bank", label: "Bank", required: true },
          { name: "accountHolder", label: "Account holder", required: true },
          { name: "accountNumber", label: "Account number", required: true },
          { name: "branchCode", label: "Branch code", required: true },
        ]}
      />
    </Card>
  );

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8 space-y-6 page-enter">
      <PageHeader
        title="Pharmacy orders"
        subtitle={`${pharmacy.name}. Customers pay the deposit and the rest straight to your account; you confirm each. Medicine questions are yours to answer.`}
      />

      {/* The portal has no push: this page fetches new orders and messages itself. */}
      <AutoRefresh intervalMs={15_000} />

      {agreed ? null : (
        <Card key="terms" surface="warm">
          <h2 className="text-base font-semibold text-ink mb-1">Agree to the terms of use before you reply</h2>
          <p className="text-sm text-muted mb-4">
            They say how everyone on Kasi Move treats each other, customers and pharmacists alike. Read the{" "}
            <a className="underline text-ink" href={`${publicBase()}/terms`} target="_blank" rel="noopener noreferrer">terms of use</a>
            {TERMS_DRAFT ? " (still a draft)" : ""}. You can price and seal orders without them.
          </p>
          <ActionForm
            action={acceptTermsAction}
            hidden={{ version: TERMS_VERSION }}
            submitLabel="Agree"
            fields={[{ name: "agree", label: "Your agreement", placeholder: "I have read the terms of use and agree to them", type: "checkbox", required: true, wide: true }]}
          />
        </Card>
      )}

      {account ? null : bank}

      {desk.length === 0 ? (
        <EmptyState title="No orders yet" description="Medicine orders from the app appear here." icon={<Pill size={28} className="text-subtle" />} />
      ) : waiting.length === 0 ? (
        <p key="caught-up" className="flex items-center gap-2 text-sm text-ink-2">
          <CheckCircle2 size={18} className="text-ok" aria-hidden /> No customer is waiting for you. New orders and questions appear here by themselves.
        </p>
      ) : null}

      {/* One flat list with keys: an order that moves to another group keeps what is typed in it. */}
      {groups.flatMap((group) => [
        <h2 key={group.key} className="font-display font-extrabold text-[19px] tracking-[-0.025em] text-ink pt-2 flex flex-wrap items-baseline gap-x-2">
          {group.title} <span className="font-sans font-normal text-[13px] tracking-normal text-muted tabular-nums">{group.orders.length} {group.orders.length === 1 ? "order" : "orders"}</span>
        </h2>,
        ...group.orders.map(({ e, tasks, since }) => (
          <OrderCard key={e.id} e={e} tasks={tasks} since={since} now={now} agreed={agreed} closed={closed.includes(e.customerId)} />
        )),
      ])}

      {account ? bank : null}
    </div>
  );
}

interface OrderCardProps {
  e: PharmacyOrder;
  tasks: PharmacyTask[];
  since: Date;
  now: Date;
  /** The pharmacist has accepted the terms, so they may write. */
  agreed: boolean;
  /** No more messages or calls with this customer. The order itself goes on. */
  closed: boolean;
}

function OrderCard({ e, tasks, since, now, agreed, closed }: OrderCardProps) {
  const state = STATE[e.status] ?? STATE.REQUESTED;
  const hidden = { errandId: e.id };
  const done = isFinished(e.status);
  const name = e.customer.name.split(" ")[0];
  const steps = tasks.filter((t) => t !== "REPLY");
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4">
        <Avatar name={name} className="bg-brand-soft text-brand-strong thumb" />
        <h3 className="text-base font-semibold text-ink">{name}</h3>
        <Badge variant={state.variant}>{state.label}</Badge>
        {tasks.map((t) => <Badge key={t} variant="warning" dot>{TASK[t].badge}</Badge>)}
        <span className="text-sm text-muted sm:ml-auto">
          {customerWaits(tasks) ? `${now.getTime() - since.getTime() < 60_000 ? "Just now" : `Waiting ${waited(since, now)}`} · ` : ""}Ref {depositReference(e.id)}
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 min-w-0">
          <div>
            <p className="text-xs font-medium text-muted mb-1">The order</p>
            <p className="text-sm text-ink whitespace-pre-wrap break-words">
              {e.requestEnc ? readSealed(e.requestEnc) : "Not kept after sealing or closing: your own system holds the record."}
            </p>
          </div>
          {e.scriptKey ? (
            <p className="text-sm">
              <a className="underline text-ink" href={`/dashboard/pharmacy/script/${e.id}`} target="_blank" rel="noopener noreferrer">
                Open the prescription photo
              </a>
              {e.scriptCheckedAt ? " (checked)" : " (not checked yet)"}
            </p>
          ) : e.needsPrescription && e.status === "REQUESTED" ? (
            <p className="text-sm text-muted">The customer has not sent the prescription photo yet. You can price the order once you have checked it.</p>
          ) : null}
          <p className="text-sm text-muted">
            Deliver to: {e.deliveryAddress}. Service fee R{e.serviceFee.toFixed(2)}, delivery R{e.deliveryFee.toFixed(2)} (paid to the rider).
            {e.goodsEstimate && ` Medicine R${e.goodsEstimate.toFixed(2)}, deposit R${e.depositDue?.toFixed(2)}.`}
            {isErrandCloseReason(e.closeReason) &&
              ` Closed by Kasi Move: ${ERRAND_CLOSE_REASONS[e.closeReason]}.${e.depositReturnDue ? ` Return the customer's R${e.depositDue?.toFixed(2)} deposit.` : ""}`}
            {e.declineReason && ` Declined: ${PHARMACY_DECLINE_REASONS[e.declineReason as keyof typeof PHARMACY_DECLINE_REASONS] ?? e.declineReason}`}
          </p>

          {steps.length > 0 && (
            <div className="border-t border-line pt-4 space-y-4">
              <p className="text-sm font-semibold text-ink">Next: {TASK[steps[0]].todo}</p>
              {steps.includes("CALL") && closed && <p className="text-sm text-ink-2">Messages and calls are closed on this order. If you cannot price it without speaking to {name}, decline it.</p>}
              {steps.includes("CALL") && !closed && <CallCustomer errandId={e.id} />}
              {steps.includes("CALL") && !closed && (
                <ActionForm action={recordCallAction} hidden={hidden} fields={[]} submitLabel="I have spoken to the customer" />
              )}
              {steps.includes("CHECK_SCRIPT") && (
                <ActionForm action={checkScriptAction} hidden={hidden} fields={[]} submitLabel="I have checked the prescription" />
              )}
              {steps.includes("PRICE") && (
                <ActionForm
                  action={quoteAction}
                  hidden={hidden}
                  submitLabel="Approve and send the price"
                  successMessage="Approved and priced. The customer now sees your account and the deposit."
                  fields={[
                    { name: "goods", label: "Medicine total at your price (R)", type: "number", required: true, hint: "The slip goes in the sealed bag." },
                    {
                      name: "exclusionsApplied",
                      label: "Before you approve",
                      placeholder: "No Schedule 5, 6 or other controlled medicine, and nothing that must stay cold",
                      type: "checkbox",
                      required: true,
                      wide: true,
                    },
                  ]}
                />
              )}
              {steps.includes("FIND_DEPOSIT") && (
                <ActionForm action={confirmDepositAction} hidden={hidden} fields={[]} submitLabel="The deposit is in our account" />
              )}
              {steps.includes("SEAL") && <ActionForm action={sealAction} hidden={hidden} fields={[]} submitLabel="Sealed, slip inside: call a rider" />}
              {steps.includes("FIND_REST") && <ActionForm action={confirmBalanceAction} hidden={hidden} fields={[]} submitLabel="The rest is in our account" />}
            </div>
          )}

          {(e.status === "REQUESTED" || e.status === "ACCEPTED") && (
            <details className="border-t border-line pt-2">
              <summary className="cursor-pointer text-sm text-ink-2 underline min-h-11 flex items-center">
                {e.status === "REQUESTED" && !e.callRequiredAt && !closed ? "Speak to the customer first, or decline" : "Decline this order"}
              </summary>
              <div className="space-y-4 pt-2">
                {e.status === "REQUESTED" && !e.callRequiredAt && !closed && (
                  <ActionForm action={requireCallAction} hidden={hidden} fields={[]} submitLabel="I need to speak to the customer first" submitVariant="quiet" />
                )}
                <ActionForm
                  action={declineAction}
                  hidden={hidden}
                  submitLabel="Decline"
                  submitVariant="quiet"
                  fields={[
                    {
                      name: "reason",
                      label: "Why",
                      type: "select",
                      required: true,
                      options: Object.entries(PHARMACY_DECLINE_REASONS).map(([value, label]) => ({ value, label })),
                    },
                  ]}
                />
              </div>
            </details>
          )}
        </div>

        <section aria-label={`Conversation with ${name}`} className="min-w-0 rounded-[20px] s-open p-4 flex flex-col gap-4">
          <h4 className="text-sm font-semibold text-ink">Conversation with {name}</h4>
          {e.messages.length === 0 ? (
            <p className="text-sm text-muted">{done ? "No messages." : "No questions yet. You can write first, such as to ask which strength they need."}</p>
          ) : (
            <ol className="flex flex-col gap-2 max-h-96 overflow-y-auto">
              {e.messages.map((m) => (
                <li
                  key={m.id}
                  className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm text-ink whitespace-pre-wrap break-words ${
                    m.author === "PHARMACY" ? "self-end s-mint" : "self-start bg-canvas"
                  }`}
                >
                  <span className="block text-xs text-muted mb-0.5">{m.author === "PHARMACY" ? "You" : name} · {clock(m.createdAt)}</span>
                  {readSealed(m.bodyEnc)}
                </li>
              ))}
            </ol>
          )}
          {done ? (
            <p className="text-xs text-muted">This order is finished, so its conversation is closed.</p>
          ) : closed ? (
            <p className="text-sm text-ink-2">{MESSAGES_CLOSED}</p>
          ) : !agreed ? (
            <p className="text-sm text-ink-2">Agree to the terms of use, at the top of this page, to reply.</p>
          ) : (
            <ActionForm
              action={replyAction}
              hidden={hidden}
              submitLabel="Send reply"
              successMessage="Sent. The customer has been told."
              submitVariant={tasks.includes("REPLY") ? "primary" : "quiet"}
              fields={[{ name: "message", label: "Reply as the pharmacist", type: "textarea", required: true, wide: true, placeholder: "Only this customer reads it." }]}
            />
          )}
          <details className="border-t border-line pt-2">
            <summary className="cursor-pointer text-sm text-ink-2 underline min-h-11 flex items-center">Report {name} to our team</summary>
            <div className="space-y-4 pt-2">
              <p className="text-sm text-muted">
                Our team reads it, not the customer. Do not write about their medicine.{done ? "" : " The order goes on, and you can still decline it."}
              </p>
              <ActionForm
                action={reportCustomerAction}
                hidden={hidden}
                submitLabel="Send report"
                submitVariant="quiet"
                successMessage="Sent. Our team will read it."
                fields={[
                  {
                    name: "category",
                    label: "What happened",
                    type: "select",
                    required: true,
                    options: CATEGORIES_BY_ABOUT.CUSTOMER.map((value) => ({ value, label: REPORT_REASONS[value] ?? value })),
                  },
                  { name: "note", label: "In your own words", type: "textarea", required: true, wide: true },
                ]}
              />
            </div>
          </details>
        </section>
      </div>
    </Card>
  );
}
