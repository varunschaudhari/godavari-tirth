export type CartPack = { id: string; price: number };
export type Cart = Record<string, number>;

export function addOne(cart: Cart, packId: string): Cart {
  return { ...cart, [packId]: (cart[packId] ?? 0) + 1 };
}

export function removeOne(cart: Cart, packId: string): Cart {
  const n = (cart[packId] ?? 0) - 1;
  const next = { ...cart };
  if (n <= 0) delete next[packId];
  else next[packId] = n;
  return next;
}

export function setQty(cart: Cart, packId: string, qty: number): Cart {
  const next = { ...cart };
  if (!Number.isInteger(qty) || qty <= 0) delete next[packId];
  else next[packId] = Math.min(qty, 10_000);
  return next;
}

/** Sale lines at the prices on the phone now, in the order the packs are shown. */
export function cartLines(cart: Cart, packs: CartPack[]) {
  return packs.filter((p) => (cart[p.id] ?? 0) > 0).map((p) => ({ packId: p.id, qty: cart[p.id]!, unitPrice: p.price }));
}

export function cartTotal(cart: Cart, packs: CartPack[]): number {
  return cartLines(cart, packs).reduce((s, l) => s + l.qty * l.unitPrice, 0);
}

export function cartUnits(cart: Cart): number {
  return Object.values(cart).reduce((s, n) => s + n, 0);
}
