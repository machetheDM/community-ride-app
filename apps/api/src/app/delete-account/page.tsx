import type { Metadata } from "next";
import { DELETED_ITEMS, KEPT_ITEMS, LEAVES_LATER } from "@ride/db/account-deletion";
import { Bullets, linkClass, PublicDocument } from "@/app/PublicDocument";
import { privacyContact } from "@/lib/privacy";
import { DeleteForm } from "./DeleteForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Delete your account | Kasi Move" },
  description: "Delete your Kasi Move or Kasi Move Driver account and its information, without the app.",
};

/** Google Play's web deletion link: the whole deletion happens here, with no app needed (ADR 0019). */
export default function DeleteAccountPage() {
  const contact = privacyContact();
  return (
    <PublicDocument
      title="Delete your account"
      intro="One account works in both apps, and deleting it cannot be undone. We send a code to your phone to check that it is yours."
    >
      <DeleteForm />
      <section className="mt-10" aria-labelledby="goes">
        <h2 id="goes" className="text-xl font-bold">What is deleted at once</h2>
        <Bullets items={DELETED_ITEMS} />
      </section>
      <section className="mt-8" aria-labelledby="stays">
        <h2 id="stays" className="text-xl font-bold">What stays</h2>
        <Bullets items={KEPT_ITEMS} />
      </section>
      <section className="mt-8" aria-labelledby="later">
        <h2 id="later" className="text-xl font-bold">What leaves a little later</h2>
        <Bullets items={LEAVES_LATER} />
      </section>
      <section className="mt-8" aria-labelledby="help">
        <h2 id="help" className="text-xl font-bold">If it does not work</h2>
        <p className="mt-3">
          An account with a ride, order, delivery or trip still open, or with fees owed, has to finish that first.{" "}
          {contact ? (
            <>If you are stuck, or no longer have the number, write to <a className={linkClass} href={`mailto:${contact.email}`}>{contact.email}</a>.</>
          ) : (
            <>If you are stuck, ask our team through Help in the app.</>
          )}{" "}
          More in our <a className={linkClass} href="/privacy">privacy policy</a>.
        </p>
      </section>
    </PublicDocument>
  );
}
