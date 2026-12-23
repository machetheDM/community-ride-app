import Link from "next/link";

/**
 * All stores or one, as links (`?store=`), shown only to a merchant with more than one, on the
 * green top of the page. The
 * page checks the id against the merchant's own stores; an unknown one shows them all.
 */
export function StoreFilter({ stores, selected, path }: { stores: { id: string; name: string }[]; selected: string | null; path: string }) {
  if (stores.length < 2) return null;
  const items = [{ id: null, name: "All stores" }, ...stores];
  return (
    <nav aria-label="Show one store" className="flex gap-1.5 max-sm:-mx-4 max-sm:px-4 max-sm:py-1 max-sm:overflow-x-auto max-sm:[scrollbar-width:none] sm:flex-wrap">
      {items.map((s) => {
        const on = s.id === selected;
        return (
          <Link
            key={s.id ?? "all"}
            href={s.id ? `${path}?store=${s.id}` : path}
            aria-current={on ? "true" : undefined}
            className={`press shrink-0 inline-flex items-center h-11 xl:h-9 px-4 rounded-pill text-sm ${on ? "bg-canvas text-ink font-semibold" : "bg-deep-raised text-canvas hover:bg-deep-line"}`}
          >
            {s.name}
          </Link>
        );
      })}
    </nav>
  );
}
