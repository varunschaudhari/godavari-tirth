"use client";

import Link from "next/link";
import { useCart } from "./cart";

export function CartCount({ label }: { label: string }) {
  const n = useCart().reduce((s, i) => s + i.qty, 0);
  return (
    <Link href="/cart" className="cart-link">
      {label}
      {n > 0 && <span className="cart-n">{n}</span>}
    </Link>
  );
}
