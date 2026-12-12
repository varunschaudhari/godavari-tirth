import type { Currency } from "./constants";

const LOCALES: Record<Currency, string> = { INR: "en-IN", USD: "en-US", GBP: "en-GB", AED: "en-AE", CAD: "en-CA" };

/** Convert a decimal amount (₹151.50) to the smallest unit (15150). */
export function toMinor(amount: number): number {
  return Math.round(amount * 100);
}

export function fromMinor(minor: number): number {
  return minor / 100;
}

/** ₹1,999 or ₹151.50: drops .00 for whole amounts. */
export function formatMoney(minor: number, currency: Currency = "INR"): string {
  const whole = minor % 100 === 0;
  return new Intl.NumberFormat(LOCALES[currency], {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}

/** Split an amount by percentages so the parts always add up to the total (largest remainder). */
export function splitByPercent<K extends string>(total: number, shares: Record<K, number>): Record<K, number> {
  const keys = Object.keys(shares) as K[];
  const sum = keys.reduce((s, k) => s + shares[k], 0);
  if (Math.abs(sum - 100) > 1e-9) throw new Error(`Shares must add up to 100, got ${sum}`);
  const raw = keys.map((k) => ({ k, exact: (total * shares[k]) / 100 }));
  const out = {} as Record<K, number>;
  let allotted = 0;
  for (const r of raw) {
    out[r.k] = Math.floor(r.exact);
    allotted += out[r.k];
  }
  const rest = raw.sort((a, b) => (b.exact % 1) - (a.exact % 1));
  for (let i = 0; allotted < total; i++, allotted++) out[rest[i % rest.length]!.k] += 1;
  return out;
}
