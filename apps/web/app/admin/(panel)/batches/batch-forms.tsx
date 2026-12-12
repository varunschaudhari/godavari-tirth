"use client";

import { useActionState, useState } from "react";
import { QC_CHECK_LABELS, QC_CHECKS } from "@gt/shared";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { createBatchAction, decideBatchAction, labReportAction, qcCheckAction } from "./actions";

type Col = { id: string; label: string; leftLitres: number; bathDay: string | null };
type Bottle = { id: string; label: string; volumeMl: number; empty: number };

export function NewBatchForm({ collections, bottles, today }: { collections: Col[]; bottles: Bottle[]; today: string }) {
  const [state, action] = useActionState(createBatchAction, undefined);
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [counts, setCounts] = useState<Record<string, number>>({});
  const water = Object.values(picked).reduce((s, n) => s + (n || 0), 0);
  const bottleLitres = bottles.reduce((s, b) => s + ((counts[b.id] || 0) * b.volumeMl) / 1000, 0);
  return (
    <form action={action} className="stack">
      <label className="narrow">
        Filled on
        <input name="filledOn" type="date" defaultValue={today} required />
      </label>
      <fieldset>
        <legend>Water from accepted collections (litres used)</legend>
        {collections.length === 0 && <p className="muted small">No accepted collections with water left. Accept one on the Collections screen.</p>}
        <table className="data">
          <tbody>
            {collections.map((c) => (
              <tr key={c.id}>
                <td>
                  {c.label}
                  {c.bathDay && <span className="badge">Amrit Snan {c.bathDay}</span>}
                </td>
                <td className="muted small num">{c.leftLitres} L left</td>
                <td className="num">
                  <input type="hidden" name="collectionId" value={c.id} />
                  <input
                    name={`litres.${c.id}`}
                    className="qty"
                    type="number"
                    min="0"
                    max={c.leftLitres}
                    step="0.1"
                    placeholder="0"
                    onChange={(e) => setPicked({ ...picked, [c.id]: Number(e.target.value) })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </fieldset>
      <fieldset>
        <legend>Bottles filled</legend>
        <table className="data">
          <tbody>
            {bottles.map((b) => (
              <tr key={b.id}>
                <td>{b.label}</td>
                <td className="muted small num">{b.empty.toLocaleString("en-IN")} empty in stock</td>
                <td className="num">
                  <input type="hidden" name="bottleId" value={b.id} />
                  <input
                    name={`bottles.${b.id}`}
                    className="qty"
                    type="number"
                    min="0"
                    placeholder="0"
                    onChange={(e) => setCounts({ ...counts, [b.id]: Number(e.target.value) })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </fieldset>
      <p className={`small ${bottleLitres > water + 0.001 ? "error" : "muted"}`}>
        Water picked: {Math.round(water * 10) / 10} L. Bottles hold: {Math.round(bottleLitres * 10) / 10} L.
      </p>
      <div className="grid-form">
        <label>
          Retain samples kept
          <input name="retainSamples" type="number" min="0" defaultValue={2} />
        </label>
        <label>
          Note
          <input name="note" />
        </label>
      </div>
      <FormMessage state={state} />
      <div>
        <SubmitButton>Make batch</SubmitButton>
      </div>
    </form>
  );
}

export function QcCheckForm({ batchId, latest }: { batchId: string; latest: Record<string, string> }) {
  const [state, action] = useActionState(qcCheckAction.bind(null, batchId), undefined);
  return (
    <form action={action} className="row-actions">
      <select name="check">
        {QC_CHECKS.map((c) => (
          <option key={c} value={c}>
            {QC_CHECK_LABELS[c]}
            {latest[c] ? ` (now ${latest[c]})` : ""}
          </option>
        ))}
      </select>
      <select name="result">
        <option value="pass">Pass</option>
        <option value="fail">Fail</option>
      </select>
      <input name="note" placeholder="Note (optional)" />
      <SubmitButton className="btn small primary">Record check</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function LabReportForm({ batchId, url }: { batchId: string; url: string | null }) {
  const [state, action] = useActionState(labReportAction.bind(null, batchId), undefined);
  return (
    <form action={action} className="row-actions">
      <input name="url" defaultValue={url ?? ""} placeholder="https://… link to the lab report" className="wide" />
      <SubmitButton className="btn small">Save link</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function DecideForm({ batchId }: { batchId: string }) {
  const [state, action] = useActionState(decideBatchAction.bind(null, batchId), undefined);
  const [failing, setFailing] = useState(false);
  return (
    <form action={action} className="row-actions">
      {failing ? (
        <>
          <input name="note" placeholder="Why it failed" required minLength={3} className="wide" />
          <button className="btn small" type="submit" name="decision" value="fail">
            Fail batch
          </button>
          <button className="btn small link" type="button" onClick={() => setFailing(false)}>
            Back
          </button>
        </>
      ) : (
        <>
          <button className="btn primary" type="submit" name="decision" value="pass">
            Pass and release bottles
          </button>
          <button className="btn" type="button" onClick={() => setFailing(true)}>
            Fail batch
          </button>
        </>
      )}
      <FormMessage state={state} />
    </form>
  );
}
