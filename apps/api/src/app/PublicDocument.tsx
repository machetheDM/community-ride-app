import type { ReactNode } from "react";

/** The page both public documents share: the apps' colours (apps/<app>/constants/theme.ts), one column. */
export function PublicDocument({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#F4F4F1] text-[#141414]">
      <header className="bg-[#06281D] text-white">
        <div className="mx-auto max-w-2xl px-5 py-8">
          <p className="text-sm font-semibold">Kasi Move and Kasi Move Driver</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight">{title}</h1>
          <p className="mt-3 leading-relaxed">{intro}</p>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-5 py-8 leading-relaxed">{children}</main>
    </div>
  );
}

export function Bullets({ items }: { items: readonly string[] }) {
  return (
    <ul className="mt-3 list-disc space-y-2 pl-5">
      {items.map((item) => (
        <li key={item}>{item}.</li>
      ))}
    </ul>
  );
}

export const linkClass = "font-semibold text-[#0B6B4B] underline underline-offset-2";
