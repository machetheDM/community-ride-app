import { BookOpenCheck } from "lucide-react";
import { Bm25Retriever, audiencesFor, decide, MIN_CONFIDENCE } from "@ride/help-desk";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ActionForm, type FieldSpec } from "@/components/ActionForm";
import { saveArticle, setArticleApproval } from "@/lib/help-actions";
import { AUDIENCES } from "@/lib/help-forms";

export const metadata = { title: "Help articles" };
export const dynamic = "force-dynamic";

const AUDIENCE_LABELS: Record<string, string> = {
  CUSTOMER: "Passengers and shoppers",
  OPERATOR: "Drivers and riders",
  BOTH: "Everyone",
};

const SAST = new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", year: "numeric" });

function articleFields(a?: { title: string; slug: string; body: string; examples: string[]; audience: string }): FieldSpec[] {
  return [
    { name: "title", label: "Title", required: true, defaultValue: a?.title, placeholder: "Booking a ride" },
    { name: "slug", label: "Short name", defaultValue: a?.slug, hint: "Made from the title if left empty", placeholder: "booking-a-ride" },
    {
      name: "audience",
      label: "Who it is for",
      type: "select",
      required: true,
      defaultValue: a?.audience ?? "BOTH",
      options: AUDIENCES.map((v) => ({ value: v, label: AUDIENCE_LABELS[v] })),
    },
    { name: "body", label: "The answer, exactly as the chat will show it", type: "textarea", required: true, defaultValue: a?.body, wide: true },
    {
      name: "examples",
      label: "Questions people ask, one per line",
      type: "textarea",
      required: true,
      defaultValue: a?.examples.join("\n"),
      hint: "The chat matches on these as well as the title and answer",
      wide: true,
    },
  ];
}

/**
 * Help articles for the support chat (ADR 0013). The chat shows an article word for
 * word, and only once an admin has approved it; any edit sends it back to draft. The
 * tester at the top shows what the chat would do with a question, over the approved
 * articles only, exactly as the apps' route decides.
 */
export default async function HelpArticlesPage({ searchParams }: { searchParams: Promise<{ q?: string; as?: string }> }) {
  await requireAdmin();
  const { q, as } = await searchParams;
  const articles = await prisma.helpArticle.findMany({ orderBy: [{ status: "asc" }, { title: "asc" }] });
  const drafts = articles.filter((a) => a.status === "DRAFT").length;

  const asRole = as === "OPERATOR" ? "DRIVER" : "CUSTOMER";
  const question = (q ?? "").trim().slice(0, 500);
  const approved = articles.filter((a) => a.status === "APPROVED" && audiencesFor(asRole).includes(a.audience));
  const tried = question
    ? await decide(new Bm25Retriever(approved.map((a) => ({ id: a.id, slug: a.slug, title: a.title, body: a.body, examples: a.examples }))), question)
    : null;

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8 space-y-6">
      <PageHeader
        title="Help articles"
        subtitle={`${articles.length - drafts} approved · ${drafts} draft · the chat shows approved articles word for word and never writes its own answer`}
      />

      <Card>
        <p className="text-ink font-semibold">Try a question</p>
        <p className="text-muted text-xs mt-1">What the chat would do, over approved articles only. Hands over below {MIN_CONFIDENCE} confidence.</p>
        <form className="mt-3 flex flex-wrap gap-3" method="get">
          <input
            name="q"
            defaultValue={question}
            placeholder="How do I pay?"
            className="flex-1 min-w-48 bg-surface border border-line focus:border-ink rounded-lg px-3 py-2.5 text-sm text-ink outline-none"
          />
          <select name="as" defaultValue={as === "OPERATOR" ? "OPERATOR" : "CUSTOMER"} className="bg-surface border border-line rounded-lg px-3 py-2.5 text-sm text-ink">
            <option value="CUSTOMER">As a passenger</option>
            <option value="OPERATOR">As an operator</option>
          </select>
          <button type="submit" className="bg-ink hover:bg-ink-2 text-on-ink font-semibold text-sm rounded-lg px-4 py-2.5">
            Try
          </button>
        </form>
        {tried && (
          <div className="mt-4 border-l-2 border-line pl-3 text-sm">
            {tried.kind === "answer" ? (
              <p className="text-ink">
                Shows <strong>{tried.doc.title}</strong> (confidence {tried.confidence.toFixed(2)})
              </p>
            ) : (
              <p className="text-ink">
                Hands over to a person ({tried.reason.replace(/_/g, " ")}
                {tried.best ? `; best was ${tried.best.doc.title} at ${tried.best.confidence.toFixed(2)}` : ""})
              </p>
            )}
          </div>
        )}
      </Card>

      <Card>
        <p className="text-ink font-semibold mb-4">New article</p>
        <ActionForm action={saveArticle} fields={articleFields()} submitLabel="Save as draft" successMessage="Saved as a draft. Read it again, then approve it below." />
      </Card>

      {articles.length === 0 && <EmptyState title="No articles yet" description="Write the first one above. Until one is approved, the chat sends every question to a person." />}

      {articles.map((a) => (
        <Card key={`${a.id}-${a.version}`}>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <p className="text-ink font-semibold flex items-center gap-2">
                <BookOpenCheck size={14} className="text-brand" /> {a.title}
              </p>
              <p className="text-muted text-xs mt-1">
                {a.slug} · {AUDIENCE_LABELS[a.audience]} · version {a.version}
                {a.approvedAt ? ` · approved ${SAST.format(a.approvedAt)}` : ""}
              </p>
            </div>
            <Badge variant={a.status === "APPROVED" ? "success" : "warning"}>{a.status === "APPROVED" ? "approved" : "draft"}</Badge>
          </div>
          <p className="text-ink text-sm mt-4 whitespace-pre-wrap border-l-2 border-line pl-3">{a.body}</p>
          <p className="text-muted text-xs mt-3">Matches questions like: {a.examples.join(" · ")}</p>

          <div className="mt-4">
            {/* Keyed by status, so a success message never outlives the state it described. */}
            <ActionForm
              key={a.status}
              action={setArticleApproval}
              hidden={{ articleId: a.id, version: String(a.version), approve: a.status === "DRAFT" ? "true" : "false" }}
              submitLabel={a.status === "DRAFT" ? "Approve this version" : "Take back to draft"}
              successMessage={a.status === "DRAFT" ? "Approved. The chat can show it now." : "Back to draft. The chat no longer shows it."}
              fields={[]}
              submitVariant={a.status === "DRAFT" ? "primary" : "quiet"}
            />
          </div>

          <details className="mt-4">
            <summary className="text-sm text-brand cursor-pointer">Edit (sends it back to draft)</summary>
            <div className="mt-4">
              <ActionForm
                action={saveArticle}
                hidden={{ articleId: a.id, version: String(a.version) }}
                fields={articleFields(a)}
                submitLabel="Save as draft"
                successMessage="Saved as a draft."
              />
            </div>
          </details>
        </Card>
      ))}
    </div>
  );
}
