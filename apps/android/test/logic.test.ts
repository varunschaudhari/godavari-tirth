import { describe, expect, it } from "vitest";
import { addOne, cartLines, cartTotal, cartUnits, removeOne, setQty } from "../src/logic/cart";
import { parseRupees, rupees } from "../src/logic/money";
import { chunks, Receipt, toBase64, LINE_WIDTH, PAPER_CHARS } from "../src/logic/escpos";
import { billNumber, printBill, whatsappBill, whatsappLink } from "../src/logic/bill";
import { upiLink } from "../src/logic/upi";
import { applyResults, batchesToSend, type QueuedEvent } from "../src/logic/queue";
import { daySummary, expectedStock } from "../src/logic/day";
import { STRINGS, t } from "../src/logic/i18n";

const packs = [
  { id: "a", price: 5100, nameEn: "Godavari Tirth 250 ml", nameMr: "गोदावरी तीर्थ 250 मिली", nameHi: "" },
  { id: "b", price: 25100, nameEn: "Kumbh family combo with copper kalash", nameMr: "कुंभ कुटुंब संच", nameHi: "" },
];
const bill = { businessName: "Godavari Tirth", businessNameMr: "गोदावरी तीर्थ", upiId: "gt@bank", upiPayeeName: "Godavari Tirth", footerMr: "धन्यवाद", footerEn: "Thank you" };

describe("money", () => {
  it("formats paise in Indian style", () => {
    expect(rupees(123456700)).toBe("₹12,34,567");
    expect(rupees(4950)).toBe("₹49.50");
    expect(rupees(-500)).toBe("-₹5");
  });
  it("parses what staff type", () => {
    expect(parseRupees("1,250")).toBe(125000);
    expect(parseRupees("49.5")).toBe(4950);
    expect(parseRupees("")).toBe(0);
    expect(parseRupees("12a")).toBeNull();
    expect(parseRupees("1.234")).toBeNull();
  });
});

describe("cart", () => {
  it("adds, removes and totals", () => {
    let c = addOne({}, "a");
    c = addOne(c, "a");
    c = addOne(c, "b");
    expect(cartUnits(c)).toBe(3);
    expect(cartTotal(c, packs)).toBe(2 * 5100 + 25100);
    c = removeOne(c, "b");
    expect(c).toEqual({ a: 2 });
    expect(setQty(c, "a", 0)).toEqual({});
    expect(cartLines(setQty({}, "b", 4), packs)).toEqual([{ packId: "b", qty: 4, unitPrice: 25100 }]);
  });
});

describe("printer bytes", () => {
  it("base64 matches the standard encoding", () => {
    const s = "Godavari ₹ bill!";
    const bytes = new TextEncoder().encode(s);
    expect(toBase64(bytes)).toBe(btoa(String.fromCharCode(...bytes)));
    expect(toBase64(new Uint8Array([1]))).toBe("AQ==");
    expect(toBase64(new Uint8Array([1, 2]))).toBe("AQI=");
  });
  it("splits into chunks", () => {
    expect(chunks(new Uint8Array(400), 180).map((c) => c.length)).toEqual([180, 180, 40]);
  });
  it("keeps rows inside the paper and prints only ASCII", () => {
    const out = new Receipt().row("2 x Kumbh family combo with copper kalash", "₹502").build();
    const text = String.fromCharCode(...out.slice(2));
    const lines = text.split("\n").filter(Boolean);
    expect(lines.every((l) => l.length <= LINE_WIDTH)).toBe(true);
    expect(lines.at(-1)!.endsWith("Rs.502")).toBe(true);
    expect([...out].every((b) => b < 0x80)).toBe(true);
  });
});

describe("80 mm paper", () => {
  it("uses 48 characters a line and cuts the paper", () => {
    const out = new Receipt(80).rule().row("2 x Kumbh family combo with copper kalash and more", "₹502").cut().build();
    const text = String.fromCharCode(...out.slice(2));
    const lines = text.split("\n").filter((l) => l && !l.startsWith("\x1d"));
    expect(lines[0]).toBe("-".repeat(PAPER_CHARS[80]));
    expect(lines.every((l) => l.length <= 48)).toBe(true);
    expect(lines.some((l) => l.length > LINE_WIDTH)).toBe(true);
    expect([...out.slice(-4)]).toEqual([0x1d, 0x56, 0x42, 0x00]);
  });
});

describe("bills", () => {
  const sale = { clientUuid: "1b4e28ba-2fa1-11d2-883f-0016d3cca427", soldAt: "2027-01-14T04:30:00.000Z", paymentType: "upi" as const, total: 35300, lines: [{ packId: "a", qty: 2, unitPrice: 5100 }, { packId: "b", qty: 1, unitPrice: 25100 }] };
  it("numbers bills from the phone id", () => expect(billNumber(sale.clientUuid)).toBe("1B4E28BA"));
  it("prints the bill in English with the total", () => {
    const text = String.fromCharCode(...printBill(sale, packs, bill, "Amalner counter"));
    expect(text).toContain("Bill 1B4E28BA");
    expect(text).toContain("Rs.353");
    expect(text).toContain("Paid by UPI");
    expect(text).toContain("10:00");
    expect(text).not.toContain("\x1dVB");
    const wide = String.fromCharCode(...printBill(sale, packs, bill, "Amalner counter", 80));
    expect(wide).toContain("-".repeat(48));
    expect(wide.endsWith("\x1dVB\x00")).toBe(true);
  });
  it("writes the WhatsApp bill in Marathi", () => {
    const msg = whatsappBill(sale, packs, bill, "अमळनेर");
    expect(msg).toContain("*एकूण ₹353* (UPI)");
    expect(msg).toContain("2 × गोदावरी तीर्थ 250 मिली (Godavari Tirth 250 ml) = ₹102");
    expect(whatsappLink("98765 43210", "hi")).toBe("https://wa.me/919876543210?text=hi");
    expect(whatsappLink("+447700900123", "x")).toBe("https://wa.me/447700900123?text=x");
  });
});

describe("upi", () => {
  it("builds a pay link with the amount", () => {
    const link = upiLink({ upiId: "gt@bank", payeeName: "Godavari Tirth", amountPaise: 35300, note: "Bill 1B4E28BA" });
    expect(link).toBe("upi://pay?pa=gt%40bank&pn=Godavari%20Tirth&am=353.00&cu=INR&tn=Bill%201B4E28BA");
  });
});

describe("sync queue", () => {
  const ev = (id: string, user: string, at: string): QueuedEvent => ({ clientUuid: id, userId: user, kind: "sale", body: {} as never, createdAt: at, status: "queued", error: null });
  it("sends in order, grouped by who made each event", () => {
    const b = batchesToSend([ev("3", "u1", "03"), ev("1", "u1", "01"), ev("2", "u2", "02"), { ...ev("4", "u1", "04"), status: "error" }]);
    expect(b.map((x) => [x.userId, x.events.map((e) => e.clientUuid)])).toEqual([["u1", ["1"]], ["u2", ["2"]], ["u1", ["3"]]]);
    expect(batchesToSend([ev("1", "u", "1"), ev("2", "u", "2"), ev("3", "u", "3")], 2).length).toBe(2);
  });
  it("drops what the server stored, keeps refusals", () => {
    expect(applyResults([{ clientUuid: "1", kind: "sale", status: "ok" }, { clientUuid: "2", kind: "sale", status: "duplicate" }, { clientUuid: "3", kind: "close", status: "error", message: "no open day" }])).toEqual({ done: ["1", "2"], failed: [{ clientUuid: "3", message: "no open day" }] });
  });
});

describe("day on the phone", () => {
  const sales = [
    { clientUuid: "s1", sessionUuid: "d", soldAt: "", paymentType: "cash" as const, total: 5100, lines: [{ packId: "a", qty: 1 }], synced: true },
    { clientUuid: "s2", sessionUuid: "d", soldAt: "", paymentType: "upi" as const, total: 25100, lines: [{ packId: "b", qty: 1 }], synced: false },
    { clientUuid: "s3", sessionUuid: "old", soldAt: "", paymentType: "cash" as const, total: 999, lines: [{ packId: "a", qty: 9 }], synced: true },
  ];
  it("sums today's money and packs", () => {
    const s = daySummary(sales, "d");
    expect([s.bills, s.cash, s.upi, s.unsynced, s.byPack.get("a")]).toEqual([2, 5100, 25100, 1, 1]);
  });
  it("takes unsynced sales off the server's stock", () => {
    expect(Object.fromEntries(expectedStock(new Map([["a", 10], ["b", 3]]), sales))).toEqual({ a: 10, b: 2 });
  });
});

describe("translations", () => {
  it("has every word in Marathi and Hindi", () => {
    for (const k of Object.keys(STRINGS.en) as (keyof typeof STRINGS.en)[]) {
      expect(STRINGS.mr[k], k).toBeTruthy();
      expect(STRINGS.hi[k], k).toBeTruthy();
    }
    expect(t("mr", "sell")).toBe("विक्री");
  });
});
