export const SOURCE_LABELS: Record<string, string> = {
  website: "Website",
  counter: "Counters",
  stall: "Ghat stalls",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  youtube_influencer: "YouTube and influencers",
  amazon: "Amazon",
  flipkart: "Flipkart",
  meesho: "Meesho",
  wholesale: "Wholesale",
  partner: "Partners",
  corporate: "Corporate",
};

export const PRICE_CHANNEL_LABELS: Record<string, string> = { base: "Base price (MRP)", ...SOURCE_LABELS };

export const SELLS_ON_LABELS: Record<string, string> = {
  indiaShop: "India shop",
  abroadShop: "Abroad shop",
  counter: "Counters",
  stall: "Ghat stalls",
  amazon: "Amazon",
  flipkart: "Flipkart",
  meesho: "Meesho",
  indiaShopFamilyOnly: "India shop only as “send to family in India”",
};

export const COMPONENT_KIND_LABELS: Record<string, string> = {
  bottle: "Bottle",
  cap: "Cap",
  label: "Label",
  seal: "Seal",
  prasad: "Prasad",
  box: "Box",
  pouch: "Pouch",
  card: "Card",
  puja_item: "Puja item",
  other: "Other",
};

export const LOCATION_TYPE_LABELS: Record<string, string> = {
  unit: "Packing unit",
  godown: "Godown",
  counter: "Counter",
  stall: "Ghat stall",
  store: "Store",
  partner: "Partner",
  qc_hold: "QC hold",
  write_off: "Write-off",
  buyer: "Buyer",
  transit: "In transit",
};

export const dateTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
export const dateOnly = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" });

export const TRANSFER_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  sent: "On the way",
  in_transit: "On the way",
  received: "Received",
  cancelled: "Cancelled",
};

/** Why stock moved, in words. */
export const MOVEMENT_REASON_LABELS: Record<string, string> = {
  received: "Received from supplier",
  adjust: "Count adjusted",
  filled: "Filled with water",
  batch_filled: "Batch filled",
  qc_passed: "Passed QC",
  qc_failed: "Failed QC",
  used_in_packing: "Used in packing",
  packed: "Packed",
  transfer_out: "Sent on transfer",
  transfer_in: "Received on transfer",
  transfer_damaged: "Broken on transfer",
  transfer_short: "Missing on transfer",
  transfer_returned: "Transfer called back",
  sale: "Sold",
  write_off: "Written off",
  count_short: "Short at day close",
  count_over: "Over at day close",
};

export const DAY_REVIEW_LABELS: Record<string, string> = {
  open: "Open",
  matched: "Matched",
  to_review: "To review",
  queried: "Queried",
  approved: "Approved",
};
