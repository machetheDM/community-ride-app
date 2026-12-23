import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign In" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await getSession();
  if (session) redirect("/dashboard");

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-wider text-brand">Kasi Move</p>
          <h1 className="text-[28px] leading-tight font-bold tracking-tight text-ink mt-2">Sign in to the portal</h1>
          <p className="text-muted text-sm mt-2">For stores and admins. We send a code to your mobile number.</p>
        </div>

        <div className="bg-canvas border border-line rounded-xl p-6 shadow-[0_1px_2px_rgba(20,20,20,0.04)]">
          <LoginForm />
        </div>

        {process.env.NODE_ENV === "development" && (
          <p className="text-center text-muted text-xs mt-6">
            Development: the seeded shop owner is <span className="text-muted font-medium">+27 81 000 0001</span>, the
            pharmacist <span className="text-muted font-medium">+27 81 000 0002</span> and the admin{" "}
            <span className="text-muted font-medium">+27 81 000 0000</span>. The code is printed in the portal&apos;s
            server console.
          </p>
        )}
      </div>
    </div>
  );
}
