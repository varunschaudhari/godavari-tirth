"use client";

import { useSyncExternalStore } from "react";

/** The cart lives in the browser (no buyer accounts in v1). Prices are always worked out on the server. */
export type CartItem = { packId: string; qty: number; bathDay?: string; certificateName?: string };
const KEY = "gt_cart_v1";
const listeners = new Set<() => void>();
let cache: CartItem[] | null = null;
const EMPTY: CartItem[] = [];

function read(): CartItem[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    cache = Array.isArray(raw) ? (raw as CartItem[]).filter((i) => typeof i?.packId === "string" && Number.isInteger(i.qty) && i.qty > 0) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(items: CartItem[]) {
  cache = items;
  localStorage.setItem(KEY, JSON.stringify(items));
  listeners.forEach((l) => l());
}

export const cart = {
  add(item: CartItem) {
    const items = [...read()];
    // Pre-orders with different days or names are separate lines.
    const same = items.findIndex((i) => i.packId === item.packId && i.bathDay === item.bathDay && i.certificateName === item.certificateName);
    if (same >= 0) items[same] = { ...items[same]!, qty: items[same]!.qty + item.qty };
    else items.push(item);
    write(items);
  },
  setQty(index: number, qty: number) {
    const items = [...read()];
    if (!items[index]) return;
    if (qty <= 0) items.splice(index, 1);
    else items[index] = { ...items[index]!, qty };
    write(items);
  },
  clear() {
    write([]);
  },
};

export function useCart(): CartItem[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      const onStorage = (e: StorageEvent) => {
        if (e.key === KEY) {
          cache = null;
          cb();
        }
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", onStorage);
      };
    },
    read,
    () => EMPTY,
  );
}
