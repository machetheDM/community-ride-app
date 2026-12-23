import type { Metadata } from "next";
import { Bullets, linkClass, PublicDocument } from "@/app/PublicDocument";
import { POLICY_SECTIONS, POLICY_UPDATED, privacyContact } from "@/lib/privacy";

/** Read per request: the responsible party comes from the service's settings, not the build. */
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return {
    title: { absolute: "Privacy policy | Kasi Move" },
    description: "What Kasi Move and Kasi Move Driver collect, why, who sees it, and how to delete it.",
    ...(privacyContact() ? {} : { robots: { index: false, follow: false } }),
  };
}

export default function PrivacyPage() {
  const contact = privacyContact();
  return (
    <PublicDocument
      title="Privacy policy"
      intro="What we collect when you use our apps, why, who sees it, and how you delete it."
    >
      {contact ? null : (
        <p role="note" className="mb-6 rounded-xl border border-[#141414] bg-white p-4 font-semibold">
          Draft. The name and contact details of the business responsible for your information still have to be added.
        </p>
      )}
      <p className="text-sm text-[#62635F]">Last changed on {POLICY_UPDATED}</p>

      <section className="mt-6" aria-labelledby="who">
        <h2 id="who" className="text-xl font-bold">Who is responsible</h2>
        {contact ? (
          <p className="mt-3">
            {contact.responsibleParty}, {contact.address}, runs Kasi Move and is responsible for your information. The
            information officer is {contact.informationOfficer}. Write to{" "}
            <a className={linkClass} href={`mailto:${contact.email}`}>{contact.email}</a>.
          </p>
        ) : (
          <p className="mt-3">Kasi Move is a Businesses BlackBox solution. Until our contact details are here, ask us anything about your information through Help in the app.</p>
        )}
      </section>

      {POLICY_SECTIONS.map((s) => (
        <section key={s.id} className="mt-8" aria-labelledby={s.id}>
          <h2 id={s.id} className="text-xl font-bold">{s.title}</h2>
          {s.text?.map((t) => <p key={t} className="mt-3">{t}</p>)}
          {s.list ? <Bullets items={s.list} /> : null}
        </section>
      ))}

      <section className="mt-8" aria-labelledby="delete">
        <h2 id="delete" className="text-xl font-bold">Delete your account</h2>
        <p className="mt-3">
          In the app, open Profile and tap Delete my account. Without the app, use{" "}
          <a className={linkClass} href="/delete-account">our deletion page</a>.
        </p>
      </section>

      <section className="mt-8" aria-labelledby="complain">
        <h2 id="complain" className="text-xl font-bold">If you are not happy with our answer</h2>
        <p className="mt-3">
          You may complain to the Information Regulator of South Africa at{" "}
          <a className={linkClass} href="https://inforegulator.org.za/" rel="noreferrer">inforegulator.org.za</a>.
        </p>
      </section>
    </PublicDocument>
  );
}
