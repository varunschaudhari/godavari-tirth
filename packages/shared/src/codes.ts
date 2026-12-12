/** Codes shown to people: batch codes, order and transfer numbers. Times are read in IST. */

const IST_OFFSET_MIN = 330;

export function istDateParts(at: Date): { yy: string; mm: string; dd: string; yyyy: string } {
  const ist = new Date(at.getTime() + IST_OFFSET_MIN * 60_000);
  const yyyy = String(ist.getUTCFullYear());
  return {
    yyyy,
    yy: yyyy.slice(2),
    mm: String(ist.getUTCMonth() + 1).padStart(2, "0"),
    dd: String(ist.getUTCDate()).padStart(2, "0"),
  };
}

/** YYYY-MM-DD of a moment, in IST. */
export function istDate(at: Date): string {
  const p = istDateParts(at);
  return `${p.yyyy}-${p.mm}-${p.dd}`;
}

/** Batch code GT-YYMMDD-A; the letter counts batches filled that day (A..Z, then AA..). */
export function batchCode(filledOn: Date, indexThatDay: number): string {
  const p = istDateParts(filledOn);
  return `GT-${p.yy}${p.mm}${p.dd}-${letters(indexThatDay)}`;
}

export function letters(index: number): string {
  if (index < 0) throw new Error("index must be 0 or more");
  let n = index;
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

export const BATCH_CODE_RE = /^GT-\d{6}-[A-Z]+$/;

/** TR-YYMMDD-001 style numbers for transfers, orders etc. */
export function dailyNumber(prefix: string, at: Date, seq: number): string {
  const p = istDateParts(at);
  return `${prefix}-${p.yy}${p.mm}${p.dd}-${String(seq).padStart(3, "0")}`;
}
