/**
 * The text inside a static UPI QR for the business account, with the amount filled in.
 * Any UPI app reads it; the money goes straight to the bank account, and staff tick "UPI received".
 */
export function upiLink(o: { upiId: string; payeeName: string; amountPaise: number; note: string }): string {
  const params = new URLSearchParams({ pa: o.upiId, pn: o.payeeName || o.upiId, am: (o.amountPaise / 100).toFixed(2), cu: "INR", tn: o.note.slice(0, 50) });
  return `upi://pay?${params.toString().replace(/\+/g, "%20")}`;
}
