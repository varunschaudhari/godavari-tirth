import { pgEnum } from "drizzle-orm/pg-core";
import {
  BATH_DAYS,
  CARRIERS,
  CHANNELS,
  COMPONENT_KINDS,
  CURRENCIES,
  LOCATION_TYPES,
  MARKETS,
  ORDER_SOURCES,
  ORDER_STATUSES,
  PARTNER_TYPES,
  PAYMENT_MODES,
  PRICE_CHANNELS,
  QC_STATUSES,
  ROLES,
  TRANSFER_STATUSES,
} from "../../constants";

export const roleEnum = pgEnum("role", ROLES);
export const currencyEnum = pgEnum("currency", CURRENCIES);
export const marketEnum = pgEnum("market", MARKETS);
export const orderSourceEnum = pgEnum("order_source", ORDER_SOURCES);
export const priceChannelEnum = pgEnum("price_channel", PRICE_CHANNELS);
export const orderStatusEnum = pgEnum("order_status", ORDER_STATUSES);
export const locationTypeEnum = pgEnum("location_type", LOCATION_TYPES);
export const componentKindEnum = pgEnum("component_kind", COMPONENT_KINDS);
export const qcStatusEnum = pgEnum("qc_status", QC_STATUSES);
export const transferStatusEnum = pgEnum("transfer_status", TRANSFER_STATUSES);
export const bathDayEnum = pgEnum("bath_day", BATH_DAYS);
export const carrierEnum = pgEnum("carrier", CARRIERS);
export const paymentModeEnum = pgEnum("payment_mode", PAYMENT_MODES);
export const partnerTypeEnum = pgEnum("partner_type", PARTNER_TYPES);
export const channelEnum = pgEnum("channel", CHANNELS);
export const stockItemTypeEnum = pgEnum("stock_item_type", ["pack", "component", "bottle"]);
export const approvalKindEnum = pgEnum("approval_kind", ["price", "payment_mode", "user"]);
export const approvalStatusEnum = pgEnum("approval_status", ["pending", "approved", "rejected", "cancelled"]);
export const conversationChannelEnum = pgEnum("conversation_channel", ["whatsapp", "instagram"]);
export const messageDirectionEnum = pgEnum("message_direction", ["in", "out"]);
export const returnKindEnum = pgEnum("return_kind", ["breakage", "wrong_item", "quality"]);
export const campaignKindEnum = pgEnum("campaign_kind", ["influencer", "youtube", "ad"]);
export const languageEnum = pgEnum("language", ["mr", "hi", "en"]);
