/**
 * ESC/POS commands for 58 mm and 80 mm thermal printers (32 or 48 characters a line in the normal font).
 * Cheap printers only have Latin letters built in, so printed bills use the English pack names;
 * the WhatsApp bill carries the Marathi.
 */
export type Paper = 58 | 80;
export const PAPER_CHARS: Record<Paper, number> = { 58: 32, 80: 48 };
export const LINE_WIDTH = PAPER_CHARS[58];

const ESC = 0x1b;
const GS = 0x1d;

export class Receipt {
  private bytes: number[] = [ESC, 0x40]; // initialise
  readonly width: number;

  constructor(paper: Paper = 58) {
    this.width = PAPER_CHARS[paper];
  }

  private ascii(text: string) {
    for (const ch of text.replace(/₹/g, "Rs.")) {
      const c = ch.charCodeAt(0);
      this.bytes.push(c >= 0x20 && c < 0x7f ? c : 0x3f);
    }
  }

  align(a: "left" | "center" | "right") {
    this.bytes.push(ESC, 0x61, a === "left" ? 0 : a === "center" ? 1 : 2);
    return this;
  }

  bold(on: boolean) {
    this.bytes.push(ESC, 0x45, on ? 1 : 0);
    return this;
  }

  big(on: boolean) {
    this.bytes.push(GS, 0x21, on ? 0x11 : 0x00);
    return this;
  }

  line(text = "") {
    this.ascii(text);
    this.bytes.push(0x0a);
    return this;
  }

  /** Text on the left, amount on the right, wrapping long names. */
  row(left: string, right: string) {
    const room = this.width - right.replace(/₹/g, "Rs.").length - 1;
    const words = left.split(" ");
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      if ((cur + " " + w).trim().length > room) {
        if (cur) lines.push(cur);
        cur = w.slice(0, room);
      } else cur = (cur + " " + w).trim();
    }
    if (cur) lines.push(cur);
    lines.forEach((l, i) => {
      if (i === lines.length - 1) this.line(l.padEnd(room + 1) + right.replace(/₹/g, "Rs."));
      else this.line(l);
    });
    return this;
  }

  rule() {
    return this.line("-".repeat(this.width));
  }

  feed(lines = 3) {
    this.bytes.push(ESC, 0x64, lines);
    return this;
  }

  /** Partial paper cut; printers without a cutter ignore it. Most 80 mm printers have one. */
  cut() {
    this.bytes.push(GS, 0x56, 0x42, 0x00);
    return this;
  }

  build(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Base64 without Buffer (not in React Native). The Bluetooth library takes base64. */
export function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += B64[a >> 2]! + B64[((a & 3) << 4) | ((b ?? 0) >> 4)]!;
    out += b === undefined ? "=" : B64[((b & 15) << 2) | ((c ?? 0) >> 6)]!;
    out += c === undefined ? "=" : B64[c & 63]!;
  }
  return out;
}

/** Split into pieces small enough for one Bluetooth write. */
export function chunks(bytes: Uint8Array, size = 180): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < bytes.length; i += size) out.push(bytes.slice(i, i + size));
  return out;
}
