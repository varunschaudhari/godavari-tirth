"use client";

import { useEffect, useState } from "react";
import type { CartItem } from "./cart";

export type QuoteView = {
  lines: { packId: string; nameEn: string; nameMr: string; nameHi: string; qty: number; unitPrice: number; lineTotal: number; bathDay?: string; certificateName?: string; imagePath: string | null }[];
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  problems: string[];
};

/** Asks the server to price the cart whenever it changes. */
export function useQuote(items: CartItem[], couponCode: string) {
  const [quote, setQuote] = useState<QuoteView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(items) + couponCode;
  useEffect(() => {
    let live = true;
    if (items.length === 0) {
      setQuote(null);
      return;
    }
    fetch("/api/shop/quote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines: items, couponCode: couponCode || undefined }) })
      .then(async (r) => {
        const data = (await r.json()) as QuoteView & { error?: string };
        if (!live) return;
        if (!r.ok) setError(data.error ?? "Error");
        else {
          setError(null);
          setQuote(data);
        }
      })
      .catch(() => live && setError("Network error"));
    return () => {
      live = false;
    };
  }, [key]);
  return { quote, error };
}
