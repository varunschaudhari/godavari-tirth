/** ₹1,234 or ₹1,234.50 from paise. */
export function rupees(paise: number): string {
  const neg = paise < 0;
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const part = abs % 100;
  const s = whole.toLocaleString("en-IN");
  return `${neg ? "-" : ""}₹${s}${part ? `.${String(part).padStart(2, "0")}` : ""}`;
}

/** Rupees typed by staff ("500", "499.50") to paise; null if it isn't a number. */
export function parseRupees(input: string): number | null {
  const s = input.trim().replace(/,/g, "");
  if (s === "") return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}
