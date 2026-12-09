"use client";

import { useEffect, useRef } from "react";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { useBag } from "@/lib/bag";
import { SHOP_HOST, VARIANT_INDEX } from "@/components/hero/data";

/** "Your styling bag" — native modal dialog listing the local shortlist. */
export default function BagDialog() {
  const { entries, isOpen, closeBag, remove } = useBag();
  const { formatPrice } = usePreferences();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && !d.open) d.showModal();
    if (!isOpen && d.open) d.close();
  }, [isOpen]);

  const rows = entries.flatMap((e) => {
    const hit = VARIANT_INDEX.get(e.id);
    if (!hit) return [];
    const url = new URL(hit.product.url);
    if (url.hostname !== SHOP_HOST) throw new Error("Unexpected product link.");
    return [{ ...e, product: hit.product, size: hit.variant.o[0], url: url.href }];
  });
  const total = rows.reduce((s, r) => s + r.product.price * r.quantity, 0);

  const exportList = () => {
    const parts = [
      "RUNWAY — STYLING SHORTLIST",
      "Reference prices; no order or payment has been placed.",
      "",
      ...rows.map((r) => `${r.product.name} · Size ${r.size} · Quantity ${r.quantity}\n${r.url}`),
    ];
    const blob = new Blob([parts.join("\n\n")], { type: "text/plain;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = "runway-outfit-shortlist.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  return (
    <dialog
      ref={ref}
      id="bag-dialog"
      aria-labelledby="bag-title"
      onClose={closeBag}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!inside) closeBag();
      }}
      className="m-auto max-h-[85dvh] w-[min(560px,calc(100vw-32px))] overflow-auto border border-border bg-nav p-6 text-ink backdrop:bg-ink/30 backdrop:backdrop-blur-[4px]"
    >
      <div className="flex items-center justify-between gap-5">
        <h2 id="bag-title" className="m-0 text-[25px] font-normal tracking-[-0.02em]">
          Your styling bag
        </h2>
        <button
          type="button"
          id="close-bag"
          aria-label="Close styling bag"
          onClick={closeBag}
          className="grid h-11 w-11 cursor-pointer place-items-center text-[28px] leading-none"
        >
          ×
        </button>
      </div>
      <p className="text-xs leading-normal text-muted">
        A local outfit shortlist. No payment or order is collected here. Open a piece on the original demo to continue.
      </p>

      <div id="bag-items">
        {rows.length === 0 ? (
          <p className="text-xs leading-normal text-muted">
            Your styling bag is empty. Choose a size beside a piece to save it.
          </p>
        ) : (
          rows.map((r) => (
            <div key={r.id} className="grid grid-cols-[60px_1fr_auto] items-center gap-[18px] border-b border-ink/10 py-[18px]">
              {/* eslint-disable-next-line @next/next/no-img-element -- remote transparent cut-out */}
              <img src={r.product.image} alt={r.product.name} width={60} height={80} className="h-20 w-[60px] object-contain" />
              <div>
                <h3 className="m-0 mb-2 text-sm font-normal">{r.product.name}</h3>
                <p className="m-0 text-xs text-muted">
                  Size {r.size} · Quantity {r.quantity} · {formatPrice(r.product.price, "USD")}
                </p>
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-xs underline underline-offset-[3px]">
                  View original piece ↗
                </a>
              </div>
              <button
                type="button"
                aria-label={`Remove ${r.product.name}`}
                onClick={() => remove(r.id)}
                className="cursor-pointer p-3 text-xl leading-none"
              >
                ×
              </button>
            </div>
          ))
        )}
      </div>

      <p id="bag-total" className="py-3 text-right text-[15px]">
        {rows.length > 0 && `Reference subtotal ${formatPrice(total, "USD")}`}
      </p>
      <button
        type="button"
        id="export-bag"
        disabled={rows.length === 0}
        onClick={exportList}
        className="w-full cursor-pointer bg-ink px-5 py-4 text-sm text-white disabled:cursor-default disabled:opacity-40"
      >
        Download outfit shortlist
      </button>
    </dialog>
  );
}
