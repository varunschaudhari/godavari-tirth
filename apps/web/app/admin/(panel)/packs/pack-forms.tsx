"use client";

import { useActionState, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { SELLS_ON_LABELS } from "@/lib/labels";
import { saveBomAction, savePackAction, requestPricesAction } from "./actions";

export type PackFormValues = {
  sku: string;
  nameEn: string;
  nameMr: string;
  nameHi: string;
  descriptionEn: string | null;
  hsn: string | null;
  gstRate: string | null;
  weightG: number | null;
  customsDescription: string | null;
  hsCode: string | null;
  minOnlineQty: number;
  isPreorder: boolean;
  quoteOnly: boolean;
  sellsOn: Record<string, boolean | undefined>;
  imagePath: string | null;
  sortOrder: number;
  active: boolean;
};

export function PackForm({ id, values, canEdit }: { id: string | null; values: PackFormValues; canEdit: boolean }) {
  const [state, action] = useActionState(savePackAction.bind(null, id), undefined);
  return (
    <form action={action} className="grid-form">
      <fieldset disabled={!canEdit} className="span-2 plain grid-form">
        <label>
          Name (English)
          <input name="nameEn" defaultValue={values.nameEn} required />
        </label>
        <label>
          SKU
          <input name="sku" defaultValue={values.sku} required />
        </label>
        <label>
          नाव (मराठी)
          <input name="nameMr" className="mr" defaultValue={values.nameMr} required />
        </label>
        <label>
          नाम (हिंदी)
          <input name="nameHi" className="mr" defaultValue={values.nameHi} required />
        </label>
        <label className="span-2">
          Description
          <input name="descriptionEn" defaultValue={values.descriptionEn ?? ""} />
        </label>
        <label>
          HSN code
          <input name="hsn" defaultValue={values.hsn ?? ""} inputMode="numeric" placeholder="To confirm with the CA" />
        </label>
        <label>
          GST rate (%)
          <input name="gstRate" type="number" step="0.01" min="0" max="28" defaultValue={values.gstRate ?? ""} />
        </label>
        <label>
          Packed weight (grams)
          <input name="weightG" type="number" min="1" defaultValue={values.weightG ?? ""} />
        </label>
        <label>
          Smallest quantity online
          <input name="minOnlineQty" type="number" min="1" max="100" defaultValue={values.minOnlineQty} />
        </label>
        <label className="span-2">
          Customs description (orders from abroad)
          <input name="customsDescription" defaultValue={values.customsDescription ?? ""} />
        </label>
        <label>
          HS code for customs
          <input name="hsCode" defaultValue={values.hsCode ?? ""} />
        </label>
        <label>
          Picture path
          <input name="imagePath" defaultValue={values.imagePath ?? ""} placeholder="/packs/01-kumbh-prasad.png" />
        </label>
        <label>
          Order in lists
          <input name="sortOrder" type="number" min="0" defaultValue={values.sortOrder} />
        </label>
        <div className="checks">
          <label className="check">
            <input type="checkbox" name="isPreorder" defaultChecked={values.isPreorder} /> Pre-order (Amrit Snan)
          </label>
          <label className="check">
            <input type="checkbox" name="quoteOnly" defaultChecked={values.quoteOnly} /> Price on request
          </label>
          <label className="check">
            <input type="checkbox" name="active" defaultChecked={values.active} /> Show for sale
          </label>
        </div>
        <fieldset className="span-2">
          <legend>Sells on</legend>
          {Object.entries(SELLS_ON_LABELS).map(([k, label]) => (
            <label key={k} className="check">
              <input type="checkbox" name={`sellsOn.${k}`} defaultChecked={!!values.sellsOn[k]} /> {label}
            </label>
          ))}
        </fieldset>
      </fieldset>
      {canEdit && (
        <div className="span-2">
          <FormMessage state={state} />
          <SubmitButton>{id ? "Save pack" : "Add pack"}</SubmitButton>
        </div>
      )}
    </form>
  );
}

type Comp = { id: string; label: string; kind: string };

export function BomEditor({
  packId,
  lines,
  components,
  canEdit,
}: {
  packId: string;
  lines: { componentId: string; qty: number }[];
  components: Comp[];
  canEdit: boolean;
}) {
  const [rows, setRows] = useState(lines.length ? lines : [{ componentId: "", qty: 1 }]);
  const [state, action] = useActionState(saveBomAction.bind(null, packId), undefined);
  const set = (i: number, patch: Partial<{ componentId: string; qty: number }>) =>
    setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  return (
    <form action={action}>
      <input type="hidden" name="lines" value={JSON.stringify(rows)} />
      <table className="data">
        <thead>
          <tr>
            <th>Material</th>
            <th className="num">Per pack</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              <td>
                <select value={row.componentId} disabled={!canEdit} onChange={(e) => set(i, { componentId: e.target.value })}>
                  <option value="">Pick a material</option>
                  {components.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </td>
              <td className="num">
                <input
                  type="number"
                  min="0.001"
                  step="any"
                  className="qty"
                  value={row.qty}
                  disabled={!canEdit}
                  onChange={(e) => set(i, { qty: Number(e.target.value) })}
                />
              </td>
              <td>
                {canEdit && (
                  <button type="button" className="btn small" onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {canEdit && (
        <div className="row-actions">
          <button type="button" className="btn small" onClick={() => setRows((r) => [...r, { componentId: "", qty: 1 }])}>
            Add a line
          </button>
          <FormMessage state={state} />
          <SubmitButton>Save materials</SubmitButton>
        </div>
      )}
    </form>
  );
}

type PriceRow = { channel: string; currency: string; country: string | null; oldPrice: number | null; label: string; shown: string };

export function PriceEditor({
  packId,
  packName,
  rows: initial,
  channels,
  currencies,
  canEdit,
  pending,
}: {
  packId: string;
  packName: string;
  rows: PriceRow[];
  channels: { value: string; label: string }[];
  currencies: readonly string[];
  canEdit: boolean;
  pending: number;
}) {
  const [rows, setRows] = useState(initial.map((r) => ({ ...r, newPrice: "" })));
  const [adding, setAdding] = useState({ channel: "base", currency: "INR", country: "" });
  const [state, action] = useActionState(requestPricesAction.bind(null, packId, packName), undefined);
  const add = () => {
    const country = adding.country.trim().toUpperCase() || null;
    if (rows.some((r) => r.channel === adding.channel && r.currency === adding.currency && r.country === country)) return;
    const label = `${channels.find((c) => c.value === adding.channel)?.label ?? adding.channel}${country ? ` (${country})` : ""}`;
    setRows((r) => [...r, { channel: adding.channel, currency: adding.currency, country, oldPrice: null, label, shown: "—", newPrice: "" }]);
  };
  return (
    <form action={action}>
      <input
        type="hidden"
        name="rows"
        value={JSON.stringify(rows.map(({ channel, currency, country, newPrice, oldPrice }) => ({ channel, currency, country, newPrice, oldPrice })))}
      />
      {pending > 0 && (
        <p className="msg warn-bg">
          {pending} price change{pending > 1 ? "s" : ""} for this pack wait for the other owner.
        </p>
      )}
      <table className="data">
        <thead>
          <tr>
            <th>Where</th>
            <th>Currency</th>
            <th className="num">Price now</th>
            {canEdit && <th className="num">New price</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.channel}-${r.currency}-${r.country}`}>
              <td>{r.label}</td>
              <td>{r.currency}</td>
              <td className="num">{r.shown}</td>
              {canEdit && (
                <td className="num">
                  <input
                    className="qty"
                    inputMode="decimal"
                    placeholder="—"
                    value={r.newPrice}
                    onChange={(e) => setRows((all) => all.map((x, j) => (j === i ? { ...x, newPrice: e.target.value } : x)))}
                  />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {canEdit && (
        <>
          <div className="row-actions">
            <select value={adding.channel} onChange={(e) => setAdding({ ...adding, channel: e.target.value })}>
              {channels.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <select value={adding.currency} onChange={(e) => setAdding({ ...adding, currency: e.target.value })}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <input
              className="qty"
              placeholder="Country (US)"
              maxLength={2}
              value={adding.country}
              onChange={(e) => setAdding({ ...adding, country: e.target.value })}
            />
            <button type="button" className="btn small" onClick={add}>
              Add a price line
            </button>
          </div>
          <FormMessage state={state} />
          <SubmitButton>Ask the other owner to confirm</SubmitButton>
        </>
      )}
    </form>
  );
}
