export type LocalSale = { clientUuid: string; sessionUuid: string | null; soldAt: string; paymentType: "cash" | "upi"; total: number; lines: { packId: string; qty: number }[]; synced: boolean };

/** The day so far on this phone: money by payment type and packs sold. */
export function daySummary(sales: LocalSale[], sessionUuid: string | null) {
  const mine = sales.filter((s) => s.sessionUuid === sessionUuid);
  const byPack = new Map<string, number>();
  for (const s of mine) for (const l of s.lines) byPack.set(l.packId, (byPack.get(l.packId) ?? 0) + l.qty);
  return {
    bills: mine.length,
    cash: mine.filter((s) => s.paymentType === "cash").reduce((t, s) => t + s.total, 0),
    upi: mine.filter((s) => s.paymentType === "upi").reduce((t, s) => t + s.total, 0),
    byPack,
    unsynced: mine.filter((s) => !s.synced).length,
  };
}

/**
 * Stock the phone expects now: the server's figure at the last sync, less sales made since that the
 * server hasn't seen yet.
 */
export function expectedStock(serverStock: Map<string, number>, sales: LocalSale[]): Map<string, number> {
  const out = new Map(serverStock);
  for (const s of sales) if (!s.synced) for (const l of s.lines) out.set(l.packId, (out.get(l.packId) ?? 0) - l.qty);
  return out;
}
