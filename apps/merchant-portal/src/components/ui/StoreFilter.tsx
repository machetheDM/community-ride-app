import Link from "next/link";

/**
 * All stores or one, as links (`?store=`), shown only to a merchant with more than one. The
 * page checks the id against the merchant's own stores; an unknown one shows them all.
 */
export function StoreFilter({ stores, selected, path }: { stores: { id: string; name: string }[]; selected: string | null; path: string }) {
  if (stores.length < 2) return null;
  const items = [{ id: null, name: "All stores" }, ...stores];
  return (
    <nav aria-label="Show one store" className="flex flex-wrap gap-1.5">
      {items.map((s) => {
        const on = s.id === selected;
        return (
          <Link
            key={s.id ?? "all"}
            href={s.id ? `${path}?store=${s.id}` : path}
            aria-current={on ? "true" : undefined}
            className={`press inline-flex items-center h-11 xl:h-9 px-4 rounded-pill text-sm border ${on ? "bg-brand-soft border-brand/30 text-brand-strong font-semibold" : "bg-canvas border-line text-ink-2 hover:bg-sunken"}`}
          >
            {s.name}
          </Link>
        );
      })}
    </nav>
  );
}
