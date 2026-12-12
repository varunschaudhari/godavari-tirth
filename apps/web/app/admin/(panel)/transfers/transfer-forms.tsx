"use client";

import { useActionState, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { cancelAction, createTransferAction, dispatchAction, receiveAction } from "./actions";

type Item = { key: string; label: string; onHand: number };

export function NewTransferForm({
  fromId,
  fromName,
  places,
  defaultTo,
  items,
}: {
  fromId: string;
  fromName: string;
  places: { id: string; name: string }[];
  defaultTo?: string;
  items: Item[];
}) {
  const [state, action] = useActionState(createTransferAction, undefined);
  const [rows, setRows] = useState(() => Math.min(Math.max(items.length, 1), 3));
  if (items.length === 0) return <p className="muted">{fromName} has nothing in stock to send.</p>;
  return (
    <form action={action}>
      <input type="hidden" name="fromLocationId" value={fromId} />
      <div className="row-actions">
        <span>
          From <strong>{fromName}</strong>
        </span>
        <label>
          To
          <select name="toLocationId" defaultValue={defaultTo} required>
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <table className="data">
        <thead>
          <tr>
            <th>Item</th>
            <th className="num">Units to send</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, i) => (
            <tr key={i}>
              <td>
                <select name="item" defaultValue={items[i]?.key ?? ""} className="wide">
                  <option value="">Pick an item</option>
                  {items.map((it) => (
                    <option key={it.key} value={it.key}>
                      {it.label}: {it.onHand} on hand
                    </option>
                  ))}
                </select>
              </td>
              <td className="num">
                <input name="qty" type="number" min="1" className="qty" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <button type="button" className="btn small" onClick={() => setRows(rows + 1)} disabled={rows >= 50}>
          Add a line
        </button>
      </p>
      <label className="block">
        Note (optional)
        <input name="note" maxLength={500} className="wide" placeholder="Vehicle, driver, anything the other side should know" />
      </label>
      <p className="muted small">Stock leaves {fromName} oldest batch first when you send. A draft moves nothing.</p>
      <div className="row-actions">
        <button type="submit" name="send" value="1" className="btn primary">
          Send now
        </button>
        <SubmitButton className="btn">Save as draft</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function DraftActions({ id }: { id: string }) {
  const [sendState, send] = useActionState(dispatchAction, undefined);
  const [cancelState, cancel] = useActionState(cancelAction, undefined);
  return (
    <div className="row-actions">
      <form action={send}>
        <input type="hidden" name="id" value={id} />
        <SubmitButton>Send now</SubmitButton>
      </form>
      <form action={cancel}>
        <input type="hidden" name="id" value={id} />
        <SubmitButton className="btn">Cancel draft</SubmitButton>
      </form>
      <FormMessage state={sendState ?? cancelState} />
    </div>
  );
}

export function CallBackButton({ id }: { id: string }) {
  const [state, cancel] = useActionState(cancelAction, undefined);
  const [sure, setSure] = useState(false);
  return (
    <form action={cancel} className="row-actions">
      <input type="hidden" name="id" value={id} />
      {sure ? (
        <>
          <span className="small">Everything on this transfer goes back into the sending place&apos;s stock.</span>
          <SubmitButton className="btn">Yes, call it back</SubmitButton>
          <button type="button" className="btn link" onClick={() => setSure(false)}>
            Keep it
          </button>
        </>
      ) : (
        <button type="button" className="btn" onClick={() => setSure(true)}>
          Call back this transfer
        </button>
      )}
      <FormMessage state={state} />
    </form>
  );
}

export function ReceiveForm({ id, lines }: { id: string; lines: { name: string; batchCode: string | null; qty: number }[] }) {
  const [state, action] = useActionState(receiveAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <p className="muted small">
        Usually the Amalner or stall staff do this from the Android app. Enter what actually arrived; anything broken or missing goes to
        write-off.
      </p>
      <table className="data">
        <thead>
          <tr>
            <th>Item</th>
            <th>Batch</th>
            <th className="num">Sent</th>
            <th className="num">Arrived good</th>
            <th className="num">Broken</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td>{l.name}</td>
              <td>{l.batchCode ?? <span className="muted">None</span>}</td>
              <td className="num">{l.qty}</td>
              <td className="num">
                <input name="received" type="number" min="0" max={l.qty} defaultValue={l.qty} className="qty" required />
              </td>
              <td className="num">
                <input name="damaged" type="number" min="0" max={l.qty} defaultValue={0} className="qty" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className="block">
        Note (needed if anything is broken or missing)
        <input name="note" maxLength={500} className="wide" />
      </label>
      <div className="row-actions">
        <SubmitButton>Mark as received</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
