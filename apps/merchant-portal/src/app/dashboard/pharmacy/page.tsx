import { Lock, MessageSquare, Pill } from "lucide-react";
import { readSealed } from "@ride/db/errand-ops";
import { ERRAND_CLOSE_REASONS, PHARMACY_DECLINE_REASONS, depositReference, isErrandCloseReason } from "@ride/db/errands";
import { prisma } from "@/lib/prisma";
import { requireMerchant } from "@/lib/session";
import {
  checkScriptAction,
  confirmBalanceAction,
  confirmDepositAction,
  declineAction,
  quoteAction,
  recordCallAction,
  requireCallAction,
  replyAction,
  savePharmacyAccountAction,
  sealAction,
} from "@/lib/errand-actions";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ActionForm } from "@/components/ActionForm";
import { AutoRefresh } from "@/components/AutoRefresh";
import { CallCustomer } from "@/components/CallCustomer";

export const metadata = { title: "Pharmacy orders" };
export const dynamic = "force-dynamic";

const STATE: Record<string, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" }> = {
  REQUESTED: { label: "To price", variant: "warning" },
  ACCEPTED: { label: "Waiting for deposit", variant: "info" },
  DEPOSIT_CONFIRMED: { label: "Prepare and seal", variant: "warning" },
  PACKED: { label: "Sealed, with a rider", variant: "info" },
  DELIVERED: { label: "Delivered", variant: "success" },
  CANCELLED: { label: "Cancelled", variant: "default" },
  DECLINED: { label: "Declined", variant: "default" },
};

/**
 * The partner pharmacy's orders (backlog R10, ADR 0017). Each order's text and messages are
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

  const [account, errands] = await Promise.all([
    prisma.payeeAccount.findUnique({ where: { userId: session.userId }, select: { last4: true } }),
    prisma.errand.findMany({
      where: { kind: "PHARMACY", payeeUserId: session.userId },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        status: true,
        requestEnc: true,
        needsPrescription: true,
        scriptKey: true,
        scriptCheckedAt: true,
        callRequiredAt: true,
        callDoneAt: true,
        goodsEstimate: true,
        depositDue: true,
        serviceFee: true,
        deliveryFee: true,
        deliveryAddress: true,
        balanceConfirmedAt: true,
        declineReason: true,
        closeReason: true,
        depositReturnDue: true,
        createdAt: true,
        customer: { select: { name: true } },
        messages: { orderBy: { createdAt: "asc" }, select: { id: true, author: true, bodyEnc: true, createdAt: true } },
      },
    }),
  ]);

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8 space-y-6 page-enter">
      <PageHeader
        title="Pharmacy orders"
        subtitle={`${pharmacy.name}. Customers pay the deposit and the rest straight to your account; you confirm each. Medicine questions are yours to answer.`}
      />

      {/* The portal has no push: this page fetches new orders and messages itself. */}
      <AutoRefresh intervalMs={20_000} />

      <Card>
        <h2 className="text-base font-semibold text-ink mb-1 flex items-center gap-2">
          <Lock size={18} aria-hidden /> Your bank account
        </h2>
        <p className="text-sm text-muted mb-4">
          {account ? `Saved, ending ${account.last4}. ` : "Not saved yet: customers cannot pay a deposit until it is. "}
          Shown only to a customer whose order you have priced, until you record the rest as paid. Kept encrypted.
        </p>
        <ActionForm
          action={savePharmacyAccountAction}
          submitLabel={account ? "Replace account" : "Save account"}
          fields={[
            { name: "bank", label: "Bank", required: true },
            { name: "accountHolder", label: "Account holder", required: true },
            { name: "accountNumber", label: "Account number", required: true },
            { name: "branchCode", label: "Branch code", required: true },
          ]}
        />
      </Card>

      {errands.length === 0 ? (
        <EmptyState title="No orders yet" description="Medicine orders from the app appear here." icon={<Pill size={28} className="text-subtle" />} />
      ) : (
        errands.map((e) => {
          const state = STATE[e.status] ?? STATE.REQUESTED;
          const hidden = { errandId: e.id };
          return (
            <Card key={e.id}>
              <div className="flex flex-wrap items-center gap-3 mb-3">
                <h2 className="text-base font-semibold text-ink">{e.customer.name.split(" ")[0]}</h2>
                <Badge variant={state.variant} dot>{state.label}</Badge>
                {e.needsPrescription && <Badge variant="warning">Prescription</Badge>}
                <span className="text-sm text-muted">Ref {depositReference(e.id)}</span>
              </div>
              <p className="text-sm text-ink whitespace-pre-wrap mb-2">
                {e.requestEnc ? readSealed(e.requestEnc) : "Not kept after sealing or closing: your own system holds the record."}
              </p>
              {e.callRequiredAt && !e.callDoneAt && (
                <div className="mb-3 space-y-2">
                  <p className="text-sm text-ink">Speak to the customer before approving.</p>
                  <CallCustomer errandId={e.id} />
                </div>
              )}
              <p className="text-sm text-muted mb-4">
                To {e.deliveryAddress}. Service fee R{e.serviceFee.toFixed(2)}, delivery R{e.deliveryFee.toFixed(2)} (paid to the rider).
                {e.goodsEstimate && ` Medicine R${e.goodsEstimate.toFixed(2)}, deposit R${e.depositDue?.toFixed(2)}.`}
                {isErrandCloseReason(e.closeReason) &&
                  ` Closed by Kasi Move: ${ERRAND_CLOSE_REASONS[e.closeReason]}.${e.depositReturnDue ? ` Return the customer's R${e.depositDue?.toFixed(2)} deposit.` : ""}`}
                {e.declineReason && ` Declined: ${PHARMACY_DECLINE_REASONS[e.declineReason as keyof typeof PHARMACY_DECLINE_REASONS] ?? e.declineReason}`}
              </p>

              {e.scriptKey && (
                <p className="text-sm mb-4">
                  <a className="underline text-ink" href={`/dashboard/pharmacy/script/${e.id}`} target="_blank" rel="noopener noreferrer">
                    Open the prescription photo
                  </a>
                  {e.scriptCheckedAt ? " (checked)" : " (not checked yet)"}
                </p>
              )}

              {e.messages.length > 0 && (
                <ol className="space-y-2 mb-4" aria-label="Conversation">
                  {e.messages.map((m) => (
                    <li key={m.id} className={`text-sm rounded-lg px-3 py-2 ${m.author === "PHARMACY" ? "bg-surface border border-line" : "bg-line"}`}>
                      <span className="font-semibold">{m.author === "PHARMACY" ? "You" : "Customer"}: </span>
                      {readSealed(m.bodyEnc)}
                    </li>
                  ))}
                </ol>
              )}

              <div className="grid gap-4 xl:grid-cols-2">
                {e.status === "REQUESTED" && e.scriptKey && !e.scriptCheckedAt && (
                  <ActionForm action={checkScriptAction} hidden={hidden} fields={[]} submitLabel="I have checked the prescription" />
                )}
                {e.status === "REQUESTED" && !e.callRequiredAt && (
                  <ActionForm action={requireCallAction} hidden={hidden} fields={[]} submitLabel="I need to speak to the customer first" submitVariant="quiet" />
                )}
                {e.status === "REQUESTED" && e.callRequiredAt && !e.callDoneAt && (
                  <ActionForm action={recordCallAction} hidden={hidden} fields={[]} submitLabel="I have spoken to the customer" />
                )}
                {e.status === "REQUESTED" && (!e.callRequiredAt || e.callDoneAt) && (
                  <ActionForm
                    action={quoteAction}
                    hidden={hidden}
                    submitLabel="Approve and send the price"
                    successMessage="Approved and priced. The customer now sees your account and the deposit."
                    fields={[
                      { name: "goods", label: "Medicine total at your price (R)", type: "number", required: true, hint: "The slip goes in the sealed bag." },
                      {
                        name: "exclusionsApplied",
                        label: "No Schedule 5, 6 or other controlled medicine, and nothing that must stay cold",
                        type: "checkbox",
                        required: true,
                        wide: true,
                      },
                    ]}
                  />
                )}
                {(e.status === "REQUESTED" || e.status === "ACCEPTED") && (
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
                )}
                {e.status === "ACCEPTED" && (
                  <ActionForm action={confirmDepositAction} hidden={hidden} fields={[]} submitLabel="The deposit is in our account" />
                )}
                {e.status === "DEPOSIT_CONFIRMED" && (
                  <ActionForm action={sealAction} hidden={hidden} fields={[]} submitLabel="Sealed, slip inside: call a rider" />
                )}
                {(e.status === "PACKED" || e.status === "DELIVERED") && !e.balanceConfirmedAt && (
                  <ActionForm action={confirmBalanceAction} hidden={hidden} fields={[]} submitLabel="The rest is in our account" />
                )}
                {!["DELIVERED", "CANCELLED", "DECLINED"].includes(e.status) && (
                  <ActionForm
                    action={replyAction}
                    hidden={hidden}
                    submitLabel="Reply"
                    submitVariant="quiet"
                    fields={[{ name: "message", label: "Reply as the pharmacist", type: "textarea", required: true, wide: true }]}
                  />
                )}
              </div>
              {e.messages.length === 0 && (
                <p className="text-xs text-subtle mt-3 flex items-center gap-1">
                  <MessageSquare size={14} aria-hidden /> No messages yet.
                </p>
              )}
            </Card>
          );
        })
      )}
    </div>
  );
}
