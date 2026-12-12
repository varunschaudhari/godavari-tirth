import { notFound } from "next/navigation";

/**
 * DRAFT policy text. Every page here must be reviewed and rewritten by the owners' CA and lawyer before launch
 * (spec: "Pre-order cancellation policy and e-commerce policies: lawyer"). The banner stays until they sign off.
 */
const POLICIES: Record<string, { title: string; body: string[] }> = {
  shipping: {
    title: "Shipping",
    body: [
      "We ship within India by India Post Speed Post, and by a courier partner for some PIN codes.",
      "Orders are packed at Nashik. Most orders leave within two working days of payment; Amrit Snan pre-orders leave after the chosen bath day's water is bottled.",
      "A delivery charge is shown at checkout before you pay. You get a tracking number on WhatsApp or email if you chose updates, and you can always track the order on this site.",
    ],
  },
  returns: {
    title: "Returns and refunds",
    body: [
      "Godavari Tirth jal is a sealed puja item, so opened bottles can't be returned.",
      "If a bottle arrives broken or leaking, send us a photo within 48 hours of delivery and we will send a new one or refund you.",
      "Refunds go back to the way you paid. The bank may take 5 to 7 working days to show it.",
    ],
  },
  "preorder-cancellation": {
    title: "Amrit Snan pre-order cancellation",
    body: [
      "You can cancel an Amrit Snan pre-order for a full refund until the cut-off shown at checkout for that bath day.",
      "After the cut-off, the water is collected and bottled in your name, so the order can't be cancelled.",
      "If a bath day is moved by the authorities, we will bottle on the new day or refund you, as you choose.",
    ],
  },
  privacy: {
    title: "Privacy",
    body: [
      "We keep your name, mobile number, email and delivery address only to deliver your order, send the updates you asked for and answer your questions.",
      "Payments are handled by our payment provider; we never see or store your card or UPI details.",
      "We share your address only with the post office or courier delivering your order. Write to the grievance officer to see or delete your details.",
    ],
  },
  terms: {
    title: "Terms",
    body: [
      "Godavari Tirth jal is sold for puja and rituals only. It is not drinking water.",
      "Prices include GST. Orders are prepaid; there is no cash on delivery.",
      "These terms are governed by the laws of India.",
    ],
  },
  grievance: {
    title: "Grievance officer",
    body: [
      "Under the Consumer Protection (E-Commerce) Rules, 2020, the grievance officer's name, contact details and designation will be listed here.",
      "We acknowledge a complaint within 48 hours and resolve it within one month.",
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(POLICIES).map((slug) => ({ slug }));
}

export default async function PolicyPage({ params }: { params: Promise<{ slug: string }> }) {
  const p = POLICIES[(await params).slug];
  if (!p) notFound();
  return (
    <section className="narrow prose">
      <h1>{p.title}</h1>
      <p className="draft-note">Draft for review: this text is a placeholder until the business's CA and lawyer approve the final policy.</p>
      {p.body.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </section>
  );
}
