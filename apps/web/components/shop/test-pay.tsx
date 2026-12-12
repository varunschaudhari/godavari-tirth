"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** The fake payment page's button (test mode, before Razorpay is set up). */
export function TestPayButton({ url, body, next }: { url: string; body: Record<string, string>; next: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      {error && <p className="msg error">{error}</p>}
      <button
        className="btn primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
          const data = (await r.json()) as { error?: string };
          setBusy(false);
          if (!r.ok) setError(data.error ?? "Error");
          else router.push(next);
        }}
      >
        Pay (test, no real money)
      </button>
    </>
  );
}
