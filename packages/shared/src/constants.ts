export const BRAND_NAME = "StickyPie";
export const BRAND_TAGLINE = "Stick your style.";
/** Customer support inbox shown on the contact page and in help messages. */
export const SUPPORT_EMAIL = "hello@clodot.com";
/** Our WhatsApp / phone number: as shown to shoppers, and digits only for wa.me links. */
export const SUPPORT_PHONE = "+91 63790 17996";
export const WHATSAPP_NUMBER = SUPPORT_PHONE.replace(/\D/g, "");

export const CURRENCY = "INR";

/* Minimum order + shipping rates are store settings (admin → Settings); see shipping.ts. */

/** Stock at or below this (and above 0) shows a "low stock" hint. */
export const LOW_STOCK_THRESHOLD = 3;


export const ORDER_STATUSES = [
  "pending",
  "paid",
  "failed",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
] as const;

export const STATUS_LABELS: Record<(typeof ORDER_STATUSES)[number], string> = {
  pending: "Payment pending",
  paid: "Paid",
  failed: "Payment failed",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
