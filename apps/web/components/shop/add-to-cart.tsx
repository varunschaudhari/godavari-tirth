"use client";

import { useState } from "react";
import { cart } from "./cart";

type Props = {
  packId: string;
  minQty: number;
  isPreorder: boolean;
  bathDays: { value: string; label: string }[];
  t: { addToCart: string; added: string; qty: string; bathDay: string; certName: string };
};

export function AddToCart({ packId, minQty, isPreorder, bathDays, t }: Props) {
  const [qty, setQty] = useState(minQty);
  const [bathDay, setBathDay] = useState(bathDays[0]?.value ?? "");
  const [name, setName] = useState("");
  const [done, setDone] = useState(false);
  const canAdd = !isPreorder || (bathDay && name.trim().length >= 2);
  return (
    <form
      className="stack add-to-cart"
      onSubmit={(e) => {
        e.preventDefault();
        if (!canAdd) return;
        cart.add({ packId, qty, ...(isPreorder ? { bathDay, certificateName: name.trim() } : {}) });
        setDone(true);
      }}
    >
      {isPreorder && (
        <>
          <label>
            {t.bathDay}
            <select value={bathDay} onChange={(e) => setBathDay(e.target.value)} required>
              {bathDays.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.certName}
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
          </label>
        </>
      )}
      <label>
        {t.qty}
        <span className="qty">
          <button type="button" className="btn small" onClick={() => setQty(Math.max(minQty, qty - minQty))} aria-label="-">
            −
          </button>
          <output>{qty}</output>
          <button type="button" className="btn small" onClick={() => setQty(Math.min(100, qty + minQty))} aria-label="+">
            +
          </button>
        </span>
      </label>
      <button className="btn primary" type="submit" disabled={!canAdd}>
        {done ? `✓ ${t.added}` : t.addToCart}
      </button>
    </form>
  );
}
