import type { Metadata } from "next";
import { TERMS_DRAFT } from "@ride/db/terms";
import { Bullets, linkClass, PublicDocument } from "@/app/PublicDocument";
import { TERMS_SECTIONS, TERMS_UPDATED } from "@/lib/terms";

export const metadata: Metadata = {
  title: { absolute: "Terms of use | Kasi Move" },
  description: "What you agree to when you use Kasi Move and Kasi Move Driver.",
  ...(TERMS_DRAFT ? { robots: { index: false, follow: false } } : {}),
};

export default function TermsPage() {
  return (
    <PublicDocument title="Terms of use" intro="What you agree to when you use our apps, and how we expect people to treat each other.">
      {TERMS_DRAFT ? (
        <p role="note" className="mb-6 rounded-xl border border-[#141414] bg-white p-4 font-semibold">
          Draft. These words still have to be approved before the apps open to the public.
        </p>
      ) : null}
      <p className="text-sm text-[#62635F]">Last changed on {TERMS_UPDATED}</p>

      {TERMS_SECTIONS.map((s) => (
        <section key={s.id} className="mt-8" aria-labelledby={s.id}>
          <h2 id={s.id} className="text-xl font-bold">{s.title}</h2>
          {s.text?.map((t) => <p key={t} className="mt-3">{t}</p>)}
          {s.list ? <Bullets items={s.list} /> : null}
        </section>
      ))}

      <section className="mt-8" aria-labelledby="privacy">
        <h2 id="privacy" className="text-xl font-bold">Your information</h2>
        <p className="mt-3">
          What we collect and why is in our <a className={linkClass} href="/privacy">privacy policy</a>.
        </p>
      </section>
    </PublicDocument>
  );
}
