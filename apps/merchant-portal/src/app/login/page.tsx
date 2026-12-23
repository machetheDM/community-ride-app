import Image from "next/image";
import basket from "@/images/basket.png";
import kota from "@/images/kota.png";
import parcel from "@/images/parcel.png";
import pharmacyBag from "@/images/pharmacy-bag.png";
import scooter from "@/images/scooter.png";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { AREA, BRAND } from "@/lib/brand";
import { DeepGround } from "@/components/brand/DeepGround";
import { KMark } from "@/components/brand/KMark";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign In" };
export const dynamic = "force-dynamic";

/** "Your shop sells, we deliver": the goods in front, the scooter small behind them, its wheels hidden so it stands on their ground. Back to front; our own renders. */
const GROUP = [
  { picture: scooter, at: "left-[26.3%] top-[13.3%] w-[46.9%]" },
  { picture: parcel, at: "left-[51.6%] top-[2.8%] w-[46.9%]" },
  { picture: pharmacyBag, at: "left-0 top-[0.6%] w-[46.9%]" },
  { picture: basket, at: "left-[42.2%] top-[32.8%] w-1/2" },
  { picture: kota, at: "left-[11%] top-[38.9%] w-[45.3%]" },
];

export default async function LoginPage() {
  const session = await getSession();
  if (session) redirect("/dashboard");

  return (
    <div className="on-deep relative isolate min-h-screen flex items-center justify-center gap-20 xl:gap-32 px-5 py-10">
      <div className="absolute inset-0 -z-10"><DeepGround /></div>
      <div className="hidden lg:block relative w-[46%] max-w-[640px] aspect-video" aria-hidden>
        {GROUP.map(({ picture, at }) => <Image key={at} src={picture} alt="" unoptimized loading="eager" className={`absolute h-auto ${at}`} />)}
      </div>
      <div className="w-full max-w-sm">
        <div className="mb-7 flex items-center gap-3">
          <KMark size={56} />
          <div>
            <p className="font-display font-extrabold text-[26px] leading-tight tracking-[-0.03em] text-canvas">{BRAND}</p>
            <p className="text-sm text-on-deep-muted">{AREA}</p>
          </div>
        </div>

        <div className="surface s-plain text-ink rounded-[30px] p-6 sm:p-8">
          <h1 className="font-display font-extrabold text-[26px] leading-tight tracking-[-0.03em]">Sign in to the portal</h1>
          <p className="text-muted text-sm mt-2 mb-6">For stores and admins. We send a code to your mobile number.</p>
          <LoginForm />
        </div>

        {process.env.NODE_ENV === "development" && (
          <p className="text-center text-on-deep-muted text-xs mt-6">
            Development: the seeded shop owner is <span className="text-canvas font-medium">+27 81 000 0001</span>, the
            pharmacist <span className="text-canvas font-medium">+27 81 000 0002</span> and the admin{" "}
            <span className="text-canvas font-medium">+27 81 000 0000</span>. The code is printed in the portal&apos;s
            server console.
          </p>
        )}
      </div>
    </div>
  );
}
