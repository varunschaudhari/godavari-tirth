"use client";

import { useEffect, useState } from "react";

/** Polls the order's status for a minute so the buyer sees "Paid" once the payment is confirmed. */
export function OrderStatus({ number, names, pendingText, label }: { number: string; names: Record<string, string>; pendingText: string; label: string }) {
  const [status, setStatus] = useState<string | null>(null);
  useEffect(() => {
    let n = 0;
    let stop = false;
    const tick = async () => {
      const r = await fetch(`/api/shop/order-status?number=${encodeURIComponent(number)}`, { cache: "no-store" }).catch(() => null);
      const s = r?.ok ? ((await r.json()) as { status: string | null }).status : null;
      if (stop) return;
      setStatus(s);
      if (s === "draft" && ++n < 20) setTimeout(tick, 3000);
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [number]);
  if (!status) return null;
  return (
    <>
      <p>
        {label}: <strong>{names[status] ?? status}</strong>
      </p>
      {status === "draft" && <p className="muted">{pendingText}</p>}
    </>
  );
}
