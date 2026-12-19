import { LifeBuoy } from "lucide-react";
import { decryptField } from "@ride/db/crypto";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { auditAdminRead } from "@/lib/audit";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ActionForm } from "@/components/ActionForm";
import { closeTicket, replyToTicket } from "@/lib/help-actions";

export const metadata = { title: "Support inbox" };
export const dynamic = "force-dynamic";

const SAST = new Intl.DateTimeFormat("en-ZA", {
  timeZone: "Africa/Johannesburg",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function readMessage(enc: string): string {
  try {
    return decryptField(enc);
  } catch {
    return "(The message could not be decrypted: check FIELD_ENCRYPTION_KEY on the portal.)";
  }
}

/**
 * Questions the chat could not answer, sent to us by the person's own choice (ADR
 * 0013). ADMIN only, and every view is audited: people write names, numbers and what
 * happened to them here (POPIA, threat model SC-3). Shown are the first name and
 * role, not the phone number; an admin who must call someone looks it up on Users,
 * which is audited too. Every reply is audited.
 */
export default async function SupportInboxPage() {
  const session = await requireAdmin();
  const select = {
    id: true,
    status: true,
    audience: true,
    createdAt: true,
    lastMessageAt: true,
    user: { select: { name: true, role: true } },
    messages: {
      select: { id: true, author: true, bodyEnc: true, createdAt: true, article: { select: { title: true } } },
      orderBy: { createdAt: "asc" as const },
    },
  } as const;
  const waiting = await prisma.supportTicket.findMany({ where: { status: "OPEN" }, select, orderBy: { lastMessageAt: "asc" }, take: 100 });
  const rest = await prisma.supportTicket.findMany({ where: { status: { not: "OPEN" } }, select, orderBy: { lastMessageAt: "desc" }, take: 30 });
  const tickets = [...waiting, ...rest];
  await auditAdminRead(session, "SupportTicket", tickets.length);

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8 space-y-6">
      <PageHeader title="Support inbox" subtitle={`${waiting.length} waiting on us · oldest first · replies appear in the person's app`} />

      {tickets.length === 0 && <EmptyState title="No questions" description="When the chat cannot answer and a person asks for us, it appears here." />}

      {tickets.map((t) => (
        <Card key={t.id}>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <p className="text-ink font-semibold flex items-center gap-2">
              <LifeBuoy size={14} className="text-brand" /> {t.user.name.split(" ")[0]} ({t.user.role.toLowerCase()})
            </p>
            <div className="flex items-center gap-2">
              <span className="text-muted text-xs">{SAST.format(t.lastMessageAt)}</span>
              <Badge variant={t.status === "OPEN" ? "warning" : t.status === "ANSWERED" ? "info" : "neutral"}>
                {t.status === "OPEN" ? "waiting on us" : t.status === "ANSWERED" ? "answered" : "closed"}
              </Badge>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {t.messages.map((m) => (
              <div key={m.id} className={m.author === "STAFF" ? "pl-6" : ""}>
                <p className="text-muted text-xs">
                  {m.author === "STAFF" ? "Our team" : "They wrote"} · {SAST.format(m.createdAt)}
                  {m.article ? ` · after the chat showed "${m.article.title}"` : ""}
                </p>
                <p className={`text-sm mt-1 whitespace-pre-wrap border-l-2 pl-3 ${m.author === "STAFF" ? "border-brand text-ink-2" : "border-line text-ink"}`}>
                  {readMessage(m.bodyEnc)}
                </p>
              </div>
            ))}
          </div>

          {t.status !== "CLOSED" && (
            <div className="mt-5 grid gap-6 lg:grid-cols-[2fr_1fr]">
              <ActionForm
                action={replyToTicket}
                hidden={{ ticketId: t.id }}
                submitLabel="Send reply"
                successMessage="Sent. It shows in their app."
                fields={[
                  { name: "message", label: "Reply", type: "textarea", required: true, wide: true },
                  { name: "close", label: "", type: "checkbox", placeholder: "Close the question after this reply", wide: true },
                ]}
              />
              <ActionForm action={closeTicket} hidden={{ ticketId: t.id }} submitLabel="Close without replying" successMessage="Closed." fields={[]} submitVariant="quiet" />
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
