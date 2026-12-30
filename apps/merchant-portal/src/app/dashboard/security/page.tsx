import { KeyRound, Smartphone } from "lucide-react";
import { RECOVERY_CODES } from "@ride/db/admin-authenticator";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { ChangePhone, RenewRecoveryCodes } from "@/components/SecurityForms";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata = { title: "Sign-in security" };
export const dynamic = "force-dynamic";

/** An admin's own second step (ADR 0023). Nobody sees or changes another admin's here. */
export default async function SecurityPage() {
  const session = await requireAdmin();
  const own = await prisma.adminAuthenticator.findUniqueOrThrow({
    where: { userId: session.userId },
    select: { setUpAt: true, recoveryHashes: true },
  });
  const left = own.recoveryHashes.length;
  const since = own.setUpAt.toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" });

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader title="Sign-in security" subtitle="Your authenticator app and recovery codes" />
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <Card>
          <div className="flex items-center gap-2 mb-3">
            <div className="p-2 rounded-lg bg-brand-soft">
              <Smartphone size={18} className="text-brand" aria-hidden />
            </div>
            <h2 className="text-sm font-semibold text-ink">Authenticator app</h2>
          </div>
          <p className="text-sm text-ink-2">On since {since}. You type a code from it each time you sign in.</p>
          <ChangePhone />
        </Card>
        <Card>
          <div className="flex items-center gap-2 mb-3">
            <div className="p-2 rounded-lg bg-info-soft">
              <KeyRound size={18} className="text-info" aria-hidden />
            </div>
            <h2 className="text-sm font-semibold text-ink">Recovery codes</h2>
          </div>
          <p className="text-sm text-ink-2">
            {left} of {RECOVERY_CODES} left. Each lets you in once if you lose your phone.
          </p>
          {left <= 2 ? <p className="mt-2 text-sm text-warn">Make new codes soon: with none left and no phone, you are locked out.</p> : null}
          <RenewRecoveryCodes />
        </Card>
      </div>
    </div>
  );
}
