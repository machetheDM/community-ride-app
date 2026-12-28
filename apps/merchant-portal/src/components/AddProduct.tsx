"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Card } from "@/components/ui/Card";

/**
 * The form for a new product, behind one button: on a phone it used to push the
 * menu itself off the first screen. Open from the start while there is nothing
 * to sell, and it stays open after a save, for the next product.
 */
export function AddProduct({ first, children }: { first: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(first);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-main press mb-4 inline-flex items-center gap-2 min-h-11 px-5 rounded-pill text-sm font-semibold">
        <Plus size={17} aria-hidden /> Add a product
      </button>
    );
  }
  return (
    <Card className="mb-4">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="text-[15px] font-semibold text-ink">{first ? "Add the first product" : "Add a product"}</h3>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close the form" className="press w-11 h-11 -my-2 -mr-2 rounded-pill flex items-center justify-center text-muted hover:text-ink">
          <X size={18} aria-hidden />
        </button>
      </div>
      {children}
    </Card>
  );
}
