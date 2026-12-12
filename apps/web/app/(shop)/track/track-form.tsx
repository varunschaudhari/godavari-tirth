"use client";

import { useActionState } from "react";
import { formatMoney } from "@gt/shared/money";
import { SubmitButton } from "@/components/form-bits";
import { BATH_DAY_LABELS, packName, type ShopLang, type ShopStrings } from "@/lib/shop-i18n";
import { trackAction, type TrackState } from "./actions";

const LOCALE: Record<ShopLang, string> = { mr: "mr-IN", hi: "hi-IN", en: "en-IN" };

export function TrackForm({ lang, t, number }: { lang: ShopLang; t: ShopStrings; number: string }) {
  const [state, action] = useActionState<TrackState, FormData>(trackAction, undefined);
  const r = state?.result;
  return (
    <>
      <form action={action} className="card stack">
        <label>
          {t.mobile}
          <input name="phone" type="tel" inputMode="numeric" required maxLength={14} />
        </label>
        <label>
          {t.orderNumber}
          <input name="number" defaultValue={number} required maxLength={30} placeholder="GTO-261212-001" />
        </label>
        <SubmitButton>{t.find}</SubmitButton>
      </form>
      {state?.notFound && <p className="msg error">{t.notFound}</p>}
      {r && (
        <section className="card stack">
          <h2>
            {r.number}: {t.statusNames[r.status] ?? r.status}
          </h2>
          <ul>
            {r.items.map((i) => (
              <li key={i.nameEn}>
                {i.qty} × {packName(i, lang)}
              </li>
            ))}
          </ul>
          {r.preorders.map((p) => (
            <p key={p.bathDay + p.certificateName} className="muted small">
              {BATH_DAY_LABELS[p.bathDay]?.[lang]} · {p.certificateName}
            </p>
          ))}
          <p>
            {t.total}: {formatMoney(r.total, r.currency)}
          </p>
          <ol className="timeline">
            {r.timeline.map((s, i) => (
              <li key={i}>
                <strong>{s.title}</strong>
                <span className="muted small">
                  {" "}
                  {new Date(s.at).toLocaleString(LOCALE[lang], { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: s.kind === "batch" ? undefined : "short" })}
                </span>
                {s.detail && <div className="small">{s.detail}</div>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
