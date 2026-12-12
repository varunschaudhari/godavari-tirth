"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cart, useCart } from "@/components/shop/cart";
import { useQuote } from "@/components/shop/use-quote";
import type { ShopLang, ShopStrings } from "@/lib/shop-i18n";
import { Totals } from "../cart/cart-view";

type PayStart = { provider: string; providerOrderId: string; amount: number; currency: string; publicKey: string | null; orderNumber: string; orderId: string };

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open(): void; on(ev: string, fn: (r: unknown) => void): void };
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't load the payment window. Check your internet and try again."));
    document.body.appendChild(s);
  });
}

export function CheckoutForm({ lang, t, defaults, testMode, coupon }: { lang: ShopLang; t: ShopStrings; defaults: { whatsapp: boolean; email: boolean }; testMode: boolean; coupon: string }) {
  const router = useRouter();
  const items = useCart();
  const { quote } = useQuote(items, coupon);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PayStart | null>(null);
  const [f, setF] = useState({ name: "", email: "", lines: "", city: "", state: "Maharashtra", pin: "", whatsapp: defaults.whatsapp, emailUpdates: defaults.email });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function openPayment(p: PayStart) {
    if (p.provider === "fake") {
      cart.clear();
      router.push(`/pay/test/${p.providerOrderId}?order=${p.orderNumber}`);
      return;
    }
    await loadRazorpay();
    const rzp = new window.Razorpay!({
      key: p.publicKey,
      amount: p.amount,
      currency: p.currency,
      order_id: p.providerOrderId,
      name: "Godavari Tirth",
      description: `${t.orderNumber} ${p.orderNumber}`,
      prefill: { name: f.name, contact: phone, email: f.email || undefined },
      theme: { color: "#7a1f2b" },
      handler: async (resp: Record<string, string>) => {
        try {
          await post("/api/shop/pay/confirm", resp);
        } finally {
          cart.clear();
          router.push(`/order/${p.orderNumber}`);
        }
      },
      modal: { ondismiss: () => setPending(p) },
    });
    rzp.open();
  }

  if (items.length === 0 && !pending) {
    return (
      <section className="card">
        <p>{t.cartEmpty}</p>
        <Link href="/shop">{t.continueShopping}</Link>
      </section>
    );
  }

  return (
    <section className="checkout">
      <h1>{t.checkoutTitle}</h1>
      {testMode && <p className="msg ok">{t.testMode}</p>}
      {error && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
      <div className="card stack">
        <h2>{t.stepPhone}</h2>
        {token ? (
          <p>
            ✓ {t.verified}: {phone}
          </p>
        ) : (
          <>
            <label>
              {t.mobile}
              <input type="tel" inputMode="numeric" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={14} />
            </label>
            <button
              className="btn"
              disabled={busy || phone.replace(/\D/g, "").length < 10}
              onClick={() =>
                run(async () => {
                  const r = await post<{ devCode?: string }>("/api/shop/otp", { phone });
                  setCodeSent(true);
                  setDevCode(r.devCode ?? null);
                })
              }
            >
              {t.sendCode}
            </button>
            {codeSent && (
              <>
                <p className="muted small">{t.codeSent}</p>
                {devCode && <p className="msg ok">Dev code: {devCode}</p>}
                <label>
                  {t.code}
                  <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} />
                </label>
                <button
                  className="btn primary"
                  disabled={busy || code.length !== 6}
                  onClick={() =>
                    run(async () => {
                      const r = await post<{ token: string }>("/api/shop/otp/verify", { phone, code });
                      setToken(r.token);
                    })
                  }
                >
                  {t.verify}
                </button>
              </>
            )}
          </>
        )}
      </div>

      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return void run(async () => openPayment({ ...(await post<PayStart>("/api/shop/pay/start", { orderId: pending.orderId })), orderId: pending.orderId }));
          if (!token) return setError(t.stepPhone);
          void run(async () => {
            const p = await post<PayStart>("/api/shop/checkout", {
              lines: items,
              phone,
              otpToken: token,
              name: f.name,
              email: f.email,
              language: lang,
              couponCode: coupon || undefined,
              address: { name: f.name, lines: f.lines, city: f.city, state: f.state, pin: f.pin },
              notifyWhatsapp: f.whatsapp,
              notifyEmail: f.emailUpdates,
            });
            setPending(p);
            await openPayment(p);
          });
        }}
      >
        <fieldset disabled={!!pending} className="stack plain">
          <h2>{t.stepAddress}</h2>
          <label>
            {t.fullName}
            <input value={f.name} onChange={set("name")} autoComplete="name" required maxLength={80} />
          </label>
          <label>
            {t.addressLines}
            <input value={f.lines} onChange={set("lines")} autoComplete="street-address" required maxLength={300} />
          </label>
          <div className="grid3">
            <label>
              {t.city}
              <input value={f.city} onChange={set("city")} autoComplete="address-level2" required maxLength={60} />
            </label>
            <label>
              {t.state}
              <input value={f.state} onChange={set("state")} autoComplete="address-level1" required maxLength={60} />
            </label>
            <label>
              {t.pin}
              <input value={f.pin} onChange={set("pin")} inputMode="numeric" autoComplete="postal-code" pattern="[1-9][0-9]{5}" required maxLength={6} />
            </label>
          </div>
          <label>
            {t.email}
            <input type="email" value={f.email} onChange={set("email")} autoComplete="email" maxLength={120} />
          </label>
          <h2>{t.stepUpdates}</h2>
          <label className="check">
            <input type="checkbox" checked={f.whatsapp} onChange={set("whatsapp")} /> {t.updatesWhatsapp}
          </label>
          <label className="check">
            <input type="checkbox" checked={f.emailUpdates} onChange={set("emailUpdates")} disabled={!f.email} /> {t.updatesEmail}
          </label>
          <p className="muted small">{t.updatesNote}</p>
        </fieldset>
        <h2>{t.stepPay}</h2>
        {quote && <Totals quote={quote} t={t} />}
        {quote?.problems.map((p) => (
          <p key={p} className="msg error">
            {p}
          </p>
        ))}
        <p className="muted small">{t.prepaidOnly}</p>
        <button className="btn primary big" disabled={busy || (!pending && (!token || !quote || quote.problems.length > 0))}>
          {busy ? t.placing : `${t.payNow} ${quote ? `₹${(quote.total / 100).toLocaleString("en-IN")}` : ""}`}
        </button>
        {pending && (
          <p className="muted small">
            {t.orderNumber}: {pending.orderNumber}
          </p>
        )}
      </form>
    </section>
  );
}
