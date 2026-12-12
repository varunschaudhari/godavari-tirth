import type { CounterBillSettings } from "@gt/shared/contracts";
import { Receipt, type Paper } from "./escpos";
import { rupees } from "./money";

export type BillSale = {
  clientUuid: string;
  soldAt: string;
  paymentType: "cash" | "upi";
  total: number;
  lines: { packId: string; qty: number; unitPrice: number }[];
};
export type BillPack = { id: string; nameEn: string; nameMr: string };

/** Short bill number from the sale's phone id: the same on paper, on WhatsApp and in the admin. */
export function billNumber(clientUuid: string): string {
  return clientUuid.replace(/-/g, "").slice(0, 8).toUpperCase();
}

const istTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function printBill(sale: BillSale, packs: BillPack[], bill: CounterBillSettings, place: string, paper: Paper = 58): Uint8Array {
  const name = (id: string) => packs.find((p) => p.id === id)?.nameEn ?? "Pack";
  const r = new Receipt(paper).align("center").bold(true).big(true).line(bill.businessName).big(false).bold(false).line(place).line(istTime(sale.soldAt)).line(`Bill ${billNumber(sale.clientUuid)}`).align("left").rule();
  for (const l of sale.lines) r.row(`${l.qty} x ${name(l.packId)}`, rupees(l.qty * l.unitPrice));
  r.rule().bold(true).row("TOTAL", rupees(sale.total)).bold(false).line(`Paid by ${sale.paymentType === "upi" ? "UPI" : "cash"}`);
  if (bill.footerEn) r.align("center").line().line(bill.footerEn);
  r.feed(3);
  if (paper === 80) r.cut();
  return r.build();
}

/** The bill as a WhatsApp message, in Marathi with English names alongside. */
export function whatsappBill(sale: BillSale, packs: BillPack[], bill: CounterBillSettings, place: string): string {
  const p = (id: string) => packs.find((x) => x.id === id);
  const lines = sale.lines.map((l) => `${l.qty} × ${p(l.packId)?.nameMr ?? ""} (${p(l.packId)?.nameEn ?? ""}) = ${rupees(l.qty * l.unitPrice)}`);
  return [
    `*${bill.businessNameMr}* | ${bill.businessName}`,
    place,
    `बिल ${billNumber(sale.clientUuid)}, ${istTime(sale.soldAt)}`,
    "",
    ...lines,
    "",
    `*एकूण ${rupees(sale.total)}* (${sale.paymentType === "upi" ? "UPI" : "रोख"})`,
    bill.footerMr,
  ]
    .filter((l, i, a) => !(l === "" && a[i - 1] === ""))
    .join("\n");
}

/** wa.me link that opens WhatsApp on the phone with the bill typed in; staff press send themselves. */
export function whatsappLink(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, "");
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}
