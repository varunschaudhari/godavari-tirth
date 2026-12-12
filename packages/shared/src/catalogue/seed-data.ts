import type { ComponentKind, Currency, LocationType, PriceChannel } from "../constants";

/**
 * Launch catalogue from the v1 build spec (Storefronts: Packs and where they sell) and the pack mockups.
 * Prices are the spec's. Bills of materials, sizes and NRI box contents are first guesses from the mockups
 * and the cost sheet: owners confirm or change them on the Packs screen.
 */

export type SeedComponent = { sku: string; en: string; mr: string; hi: string; kind: ComponentKind; volumeMl?: number; reorderPoint: number };

export const SEED_COMPONENTS: SeedComponent[] = [
  { sku: "BTL-PET-100", en: "PET bottle 100 ml", mr: "पेट बाटली १०० मिली", hi: "पेट बोतल 100 मिली", kind: "bottle", volumeMl: 100, reorderPoint: 5000 },
  { sku: "BTL-PET-250", en: "PET bottle 250 ml", mr: "पेट बाटली २५० मिली", hi: "पेट बोतल 250 मिली", kind: "bottle", volumeMl: 250, reorderPoint: 2000 },
  { sku: "BTL-KALASH-250", en: "Kalash-shaped bottle 250 ml", mr: "कलश आकाराची बाटली २५० मिली", hi: "कलश आकार की बोतल 250 मिली", kind: "bottle", volumeMl: 250, reorderPoint: 1000 },
  { sku: "BTL-CU-KALASH-200", en: "Copper kalash 200 ml", mr: "तांब्याचा कलश २०० मिली", hi: "तांबे का कलश 200 मिली", kind: "bottle", volumeMl: 200, reorderPoint: 200 },
  { sku: "CAP-STD", en: "Bottle cap with tamper ring", mr: "बाटलीचे झाकण", hi: "बोतल का ढक्कन", kind: "cap", reorderPoint: 5000 },
  { sku: "LBL-100", en: "Wrap label 100 ml", mr: "लेबल १०० मिली", hi: "लेबल 100 मिली", kind: "label", reorderPoint: 5000 },
  { sku: "LBL-250", en: "Wrap label 250 ml", mr: "लेबल २५० मिली", hi: "लेबल 250 मिली", kind: "label", reorderPoint: 2000 },
  { sku: "LBL-KALASH", en: "Kalash label and hang tag", mr: "कलश लेबल व टॅग", hi: "कलश लेबल और टैग", kind: "label", reorderPoint: 1000 },
  { sku: "SEAL-SHRINK", en: "Shrink seal", mr: "सील", hi: "सील", kind: "seal", reorderPoint: 5000 },
  { sku: "PRS-KUMKUM", en: "Red kumkum sachet", mr: "लाल कुंकू पुडी", hi: "लाल कुमकुम पुड़िया", kind: "prasad", reorderPoint: 2000 },
  { sku: "PRS-RED-THREAD", en: "Red thread", mr: "लाल धागा", hi: "लाल धागा", kind: "prasad", reorderPoint: 2000 },
  { sku: "PUJA-RED-CLOTH", en: "Red cloth", mr: "लाल वस्त्र", hi: "लाल वस्त्र", kind: "puja_item", reorderPoint: 500 },
  { sku: "PUJA-SAMAGRI", en: "Puja samagri pouch", mr: "पूजा साहित्य पुडी", hi: "पूजा सामग्री पाउच", kind: "puja_item", reorderPoint: 300 },
  { sku: "CARD-BLESSING", en: "Blessing card", mr: "आशीर्वाद कार्ड", hi: "आशीर्वाद कार्ड", kind: "card", reorderPoint: 3000 },
  { sku: "CARD-CERT", en: "Amrit Snan certificate (printed)", mr: "अमृत स्नान प्रमाणपत्र", hi: "अमृत स्नान प्रमाणपत्र", kind: "card", reorderPoint: 500 },
  { sku: "POUCH-RED", en: "Red potli pouch", mr: "लाल पोटली", hi: "लाल पोटली", kind: "pouch", reorderPoint: 2000 },
  { sku: "BOX-KRAFT-250", en: "Kraft box 75 x 75 x 185 mm", mr: "क्राफ्ट बॉक्स", hi: "क्राफ्ट बॉक्स", kind: "box", reorderPoint: 1000 },
  { sku: "BOX-TAMRA", en: "Puja kit box (maroon)", mr: "पूजा संच बॉक्स", hi: "पूजा किट बॉक्स", kind: "box", reorderPoint: 200 },
  { sku: "BOX-NRI", en: "NRI puja box (shipping-safe)", mr: "एनआरआय पूजा बॉक्स", hi: "एनआरआई पूजा बॉक्स", kind: "box", reorderPoint: 200 },
  { sku: "BOX-CORP", en: "Corporate Diwali box", mr: "कॉर्पोरेट दिवाळी बॉक्स", hi: "कॉर्पोरेट दिवाली बॉक्स", kind: "box", reorderPoint: 200 },
];

export type SeedPrice = { channel: PriceChannel; currency: Currency; country?: string; rupees: number };

export type SeedPack = {
  sku: string;
  en: string;
  mr: string;
  hi: string;
  description: string;
  sortOrder: number;
  isPreorder?: boolean;
  quoteOnly?: boolean;
  /** Smallest quantity online; for Kumbh Prasad this follows the kumbh_prasad_online_pack_size setting. */
  minOnlineQty?: number;
  sellsOn: {
    indiaShop: boolean;
    abroadShop: boolean;
    counter: boolean;
    stall: boolean;
    amazon: boolean;
    flipkart: boolean;
    meesho: boolean;
    indiaShopFamilyOnly?: boolean;
  };
  bom: { sku: string; qty: number }[];
  prices: SeedPrice[];
  image: string;
};

const water100 = [
  { sku: "BTL-PET-100", qty: 1 },
  { sku: "CAP-STD", qty: 1 },
  { sku: "LBL-100", qty: 1 },
  { sku: "SEAL-SHRINK", qty: 1 },
];
const water250 = [
  { sku: "BTL-PET-250", qty: 1 },
  { sku: "CAP-STD", qty: 1 },
  { sku: "LBL-250", qty: 1 },
  { sku: "SEAL-SHRINK", qty: 1 },
];

export const SEED_PACKS: SeedPack[] = [
  {
    sku: "KUMBH-PRASAD-100",
    en: "Kumbh Prasad",
    mr: "कुंभ प्रसाद",
    hi: "कुंभ प्रसाद",
    description: "100 ml of holy Godavari jal from Kushavarta, for puja only.",
    sortOrder: 1,
    minOnlineQty: 5,
    sellsOn: { indiaShop: true, abroadShop: false, counter: true, stall: true, amazon: false, flipkart: false, meesho: true },
    bom: water100,
    prices: [{ channel: "base", currency: "INR", rupees: 19 }],
    image: "01-kumbh-prasad.png",
  },
  {
    sku: "MANGAL-GRAH-PRASAD-100",
    en: "Mangal Grah Prasad",
    mr: "मंगळ ग्रह प्रसाद",
    hi: "मंगल ग्रह प्रसाद",
    description: "100 ml Godavari jal with red kumkum, red thread and a blessing card in a red potli.",
    sortOrder: 2,
    sellsOn: { indiaShop: true, abroadShop: false, counter: true, stall: true, amazon: false, flipkart: false, meesho: true },
    bom: [...water100, { sku: "PRS-KUMKUM", qty: 1 }, { sku: "PRS-RED-THREAD", qty: 1 }, { sku: "CARD-BLESSING", qty: 1 }, { sku: "POUCH-RED", qty: 1 }],
    prices: [{ channel: "base", currency: "INR", rupees: 51 }],
    image: "02-mangal-grah-prasad.png",
  },
  {
    sku: "MANGAL-SHANTI-250",
    en: "Mangal Shanti Pack",
    mr: "मंगळ शांती संच",
    hi: "मंगल शांति संच",
    description: "250 ml Godavari jal with kumkum, red thread, red cloth and a blessing card in a kraft box.",
    sortOrder: 3,
    sellsOn: { indiaShop: true, abroadShop: false, counter: true, stall: true, amazon: true, flipkart: true, meesho: false },
    bom: [
      ...water250,
      { sku: "PRS-KUMKUM", qty: 1 },
      { sku: "PRS-RED-THREAD", qty: 1 },
      { sku: "PUJA-RED-CLOTH", qty: 1 },
      { sku: "CARD-BLESSING", qty: 1 },
      { sku: "BOX-KRAFT-250", qty: 1 },
    ],
    prices: [{ channel: "base", currency: "INR", rupees: 151 }],
    image: "03-mangal-shanti-pack.png",
  },
  {
    sku: "TIRTH-KALASH-250",
    en: "Tirth Kalash",
    mr: "तीर्थ कलश",
    hi: "तीर्थ कलश",
    description: "250 ml Godavari jal in a kalash-shaped bottle with a hang tag, in a kraft box.",
    sortOrder: 4,
    sellsOn: { indiaShop: true, abroadShop: true, counter: true, stall: true, amazon: true, flipkart: true, meesho: false },
    bom: [
      { sku: "BTL-KALASH-250", qty: 1 },
      { sku: "CAP-STD", qty: 1 },
      { sku: "LBL-KALASH", qty: 1 },
      { sku: "SEAL-SHRINK", qty: 1 },
      { sku: "CARD-BLESSING", qty: 1 },
      { sku: "BOX-KRAFT-250", qty: 1 },
    ],
    prices: [{ channel: "base", currency: "INR", rupees: 249 }],
    image: "04-tirth-kalash.png",
  },
  {
    sku: "AMRIT-SNAN-DAY-250",
    en: "Amrit Snan Day pre-order",
    mr: "अमृत स्नान तीर्थ",
    hi: "अमृत स्नान तीर्थ",
    description: "250 ml collected at Kushavarta on the bath day you choose, with a certificate in your name.",
    sortOrder: 5,
    isPreorder: true,
    sellsOn: { indiaShop: true, abroadShop: true, counter: true, stall: true, amazon: false, flipkart: false, meesho: false },
    bom: [...water250, { sku: "CARD-BLESSING", qty: 1 }, { sku: "CARD-CERT", qty: 1 }],
    prices: [{ channel: "base", currency: "INR", rupees: 499 }],
    image: "05-amrit-snan-day.png",
  },
  {
    sku: "MANGAL-TAMRA-KIT",
    en: "Mangal Tamra Puja Kit",
    mr: "मंगळ ताम्र पूजा संच",
    hi: "मंगल ताम्र पूजा किट",
    description: "Copper kalash of Godavari jal with kumkum, red thread, red cloth and puja samagri in a gift box.",
    sortOrder: 6,
    sellsOn: { indiaShop: true, abroadShop: true, counter: true, stall: true, amazon: true, flipkart: true, meesho: false },
    bom: [
      { sku: "BTL-CU-KALASH-200", qty: 1 },
      { sku: "LBL-KALASH", qty: 1 },
      { sku: "PRS-KUMKUM", qty: 1 },
      { sku: "PRS-RED-THREAD", qty: 1 },
      { sku: "PUJA-RED-CLOTH", qty: 1 },
      { sku: "PUJA-SAMAGRI", qty: 1 },
      { sku: "CARD-BLESSING", qty: 1 },
      { sku: "BOX-TAMRA", qty: 1 },
    ],
    prices: [{ channel: "base", currency: "INR", rupees: 999 }],
    image: "06-mangal-tamra-puja-kit.png",
  },
  {
    sku: "NRI-PUJA-BOX",
    en: "NRI Puja Box",
    mr: "एनआरआय पूजा बॉक्स",
    hi: "एनआरआई पूजा बॉक्स",
    description: "Tirth Kalash with kumkum, red thread, puja samagri and a blessing card, packed to travel abroad.",
    sortOrder: 7,
    sellsOn: { indiaShop: true, indiaShopFamilyOnly: true, abroadShop: true, counter: false, stall: false, amazon: false, flipkart: false, meesho: false },
    bom: [
      { sku: "BTL-KALASH-250", qty: 1 },
      { sku: "CAP-STD", qty: 1 },
      { sku: "LBL-KALASH", qty: 1 },
      { sku: "SEAL-SHRINK", qty: 1 },
      { sku: "PRS-KUMKUM", qty: 1 },
      { sku: "PRS-RED-THREAD", qty: 1 },
      { sku: "PUJA-SAMAGRI", qty: 1 },
      { sku: "CARD-BLESSING", qty: 1 },
      { sku: "BOX-NRI", qty: 1 },
    ],
    // Rupee prices by destination from the sales plan. Prices in USD, GBP, AED and CAD are set by an owner on the Packs screen.
    prices: [
      { channel: "base", currency: "INR", rupees: 999 },
      { channel: "base", currency: "INR", country: "US", rupees: 1999 },
      { channel: "base", currency: "INR", country: "GB", rupees: 1299 },
      { channel: "base", currency: "INR", country: "AE", rupees: 999 },
      { channel: "base", currency: "INR", country: "CA", rupees: 1499 },
    ],
    image: "07-nri-puja-box.png",
  },
  {
    sku: "CORP-DIWALI-BOX",
    en: "Corporate Diwali box",
    mr: "कॉर्पोरेट दिवाळी बॉक्स",
    hi: "कॉर्पोरेट दिवाली बॉक्स",
    description: "Diwali gift box with Godavari jal and a blessing card, for companies. By quote.",
    sortOrder: 8,
    quoteOnly: true,
    sellsOn: { indiaShop: true, abroadShop: false, counter: false, stall: false, amazon: false, flipkart: false, meesho: false },
    bom: [
      { sku: "BTL-PET-100", qty: 2 },
      { sku: "CAP-STD", qty: 2 },
      { sku: "LBL-100", qty: 2 },
      { sku: "SEAL-SHRINK", qty: 2 },
      { sku: "PRS-KUMKUM", qty: 1 },
      { sku: "CARD-BLESSING", qty: 1 },
      { sku: "BOX-CORP", qty: 1 },
    ],
    prices: [{ channel: "base", currency: "INR", rupees: 449 }],
    image: "08-corporate-diwali-box.png",
  },
];

export type SeedLocation = { code: string; type: LocationType; name: string; nameMr: string };

export const SEED_LOCATIONS: SeedLocation[] = [
  { code: "NSK-UNIT", type: "unit", name: "Nashik packing unit", nameMr: "नाशिक पॅकिंग युनिट" },
  { code: "NSK-GODOWN", type: "godown", name: "Nashik godown", nameMr: "नाशिक गोडाऊन" },
  { code: "AMN-COUNTER", type: "counter", name: "Amalner counter, Mangal Grah Mandir", nameMr: "अमळनेर काउंटर, मंगळ ग्रह मंदिर" },
  { code: "PNV-COUNTER", type: "counter", name: "Panchavati counter", nameMr: "पंचवटी काउंटर" },
  { code: "QC-HOLD", type: "qc_hold", name: "QC hold (system)", nameMr: "गुणवत्ता तपासणी" },
  { code: "WRITE-OFF", type: "write_off", name: "Write-off (system)", nameMr: "नुकसान" },
  { code: "IN-TRANSIT", type: "transit", name: "In transit (system)", nameMr: "वाटेत" },
];
