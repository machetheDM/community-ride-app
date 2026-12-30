import { CheckCircle2 } from "lucide-react";
import { PROFILE_PHOTO_REFUSALS } from "@ride/db/photos";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { auditAdminRead } from "@/lib/audit";
import { approveProfilePhoto, rejectProfilePhoto } from "@/lib/profile-photo-actions";
import { ownPhotoWaiting, PHOTO_SHOWN, photosWaitingFor } from "@/lib/profile-photos";
import { PhotoButton, PhotoRejectForm } from "@/components/PhotoButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";

export const metadata = { title: "Profile photos" };
export const dynamic = "force-dynamic";

const reasonOptions = Object.entries(PROFILE_PHOTO_REFUSALS).map(([value, text]) => ({ value, label: text.charAt(0).toUpperCase() + text.slice(1) }));
const ROLE: Record<string, string> = { CUSTOMER: "Customer", DRIVER: "Driver", RIDER: "Scooter rider", ERRAND_AGENT: "Errand Agent", MERCHANT: "Shop owner", ADMIN: "Admin" };
const person = { id: true, name: true, role: true, avatar: true, avatarForJobsAt: true } as const;

/**
 * The profile photos waiting for our team (the owner's decision, 29 December 2026; threat model
 * PP-6, PP-7), oldest first, then the newest ones already shown, so one can be taken down. Until
 * a photo is approved only its owner sees it. The admin's own waits for another admin, so it is
 * shown without buttons and not counted.
 */
export default async function ProfilePhotosPage({ searchParams }: { searchParams: Promise<{ name?: string | string[] }> }) {
  const session = await requireAdmin();
  const { name: asked } = await searchParams;
  const name = typeof asked === "string" ? asked.trim().slice(0, 60) : "";
  const [own, waiting, total, anyShown, shown] = await Promise.all([
    prisma.user.findFirst({ where: ownPhotoWaiting(session.userId), select: person }),
    prisma.user.findMany({ where: photosWaitingFor(session.userId), orderBy: { avatarForJobsAt: "asc" }, take: 48, select: person }),
    prisma.user.count({ where: photosWaitingFor(session.userId) }),
    prisma.user.count({ where: PHOTO_SHOWN }),
    prisma.user.findMany({ where: { ...PHOTO_SHOWN, ...(name ? { name: { contains: name, mode: "insensitive" } } : {}) }, orderBy: { photoCheck: { checkedAt: "desc" } }, take: 24, select: person }),
  ]);

  await auditAdminRead(session, "ProfilePhoto", waiting.length + shown.length + (own ? 1 : 0));

  const ownNote = <p className="text-sm text-ink-2">Another admin must check your own photo.</p>;

  const face = (p: (typeof waiting)[number], children: React.ReactNode) => (
    <li key={p.id}>
      <Card padding="none" className="overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route, admin only */}
        <img src={`/profile-photo/${p.id}?v=${p.avatar?.slice(-12)}`} alt={`Photo ${p.name} added`} className="w-full aspect-square object-cover bg-sunken" />
        <div className="p-4 space-y-3">
          <div>
            <p className="text-base font-semibold text-ink">{p.name}</p>
            <p className="text-xs text-muted">
              {ROLE[p.role] ?? p.role} · added {p.avatarForJobsAt?.toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Johannesburg" })}
            </p>
          </div>
          {children}
        </div>
      </Card>
    </li>
  );

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader
        title="Profile photos"
        subtitle={`${total} ${total === 1 ? "photo is" : "photos are"} waiting. Only the people on a running job with this person see a photo, and only once it is approved here.`}
      />

      <Card padding="sm" className="mb-6">
        <h2 className="text-sm font-semibold text-ink mb-1">What to check</h2>
        <ul className="text-sm text-ink-2 list-disc pl-5 space-y-0.5">
          <li>One adult, alone, with a clear face. For a driver, rider or Errand Agent, the person you registered.</li>
          <li>No child, and nothing that could offend or frighten.</li>
          <li>No phone number, advert or other words.</li>
        </ul>
        <p className="text-xs text-muted mt-2">These are people&apos;s faces: do not copy or share them.</p>
      </Card>

      {waiting.length === 0 ? (
        <Card className="mb-4">
          <div className="flex items-center gap-3 text-sm text-ink-2">
            <CheckCircle2 size={18} className="text-ok" aria-hidden />
            {own ? "Nothing waiting for you." : "Nothing waiting. Every photo has been checked."}
          </div>
        </Card>
      ) : null}
      {waiting.length > 0 || own ? (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
          {own ? face(own, ownNote) : null}
          {waiting.map((p) =>
            face(
              p,
              <>
                <PhotoButton action={approveProfilePhoto} hidden={{ photoId: p.avatar ?? "" }} label="Approve" pendingLabel="Approving…" tone="primary" />
                <PhotoRejectForm action={rejectProfilePhoto} photoId={p.avatar ?? ""} reasons={reasonOptions} />
              </>,
            ),
          )}
        </ul>
      ) : null}

      {anyShown > 0 ? (
        <section className="mt-10">
          <h2 className="text-lg font-semibold text-ink">Shown now</h2>
          <p className="text-sm text-muted mb-4">After a complaint, find the person and take the photo down: they see the reason and can add another. The newest {shown.length} of {anyShown} are here.</p>
          <form className="flex flex-wrap items-end gap-3 mb-4">
            <label className="text-xs font-medium text-ink-2">
              Name
              <input name="name" defaultValue={name} maxLength={60} className="mt-1 block min-h-11 w-64 rounded-xl border border-line bg-canvas px-3 text-sm text-ink" />
            </label>
            <button type="submit" className="press btn-soft min-h-11 px-5 rounded-full text-sm font-semibold">Find</button>
          </form>
          {shown.length === 0 ? <p className="text-sm text-ink-2">Nobody with that name has a photo shown.</p> : null}
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
            {shown.map((p) => face(p, p.id === session.userId ? ownNote : <PhotoRejectForm action={rejectProfilePhoto} photoId={p.avatar ?? ""} reasons={reasonOptions} label="Take it down because" button="Take down" />))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
