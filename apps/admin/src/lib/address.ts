import { normalizePhone, type Order } from "@stickypie/shared";

export type ShipTo = Pick<Order, "id" | "customerName" | "phone" | "address1" | "address2" | "city" | "state" | "pincode">;

/** Only what the label needs, so a list of orders doesn't send everything to the browser. */
export function shipToOf(o: Order): ShipTo {
  const { id, customerName, phone, address1, address2, city, state, pincode } = o;
  return { id, customerName, phone, address1, address2, city, state, pincode };
}

/** "9876543210" → "+91 98765 43210"; anything else is shown as it was typed. */
export function displayPhone(phone: string): string {
  const d = normalizePhone(phone);
  return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : phone;
}

/** The street and city lines, without the name and phone. */
export function addressLines(o: ShipTo): string[] {
  return [o.address1, o.address2 ?? "", `${o.city}, ${o.state} - ${o.pincode}`].map((l) => l.trim()).filter(Boolean);
}

/** Name, address and phone, ready to paste into a courier form or a chat. */
export function addressText(o: ShipTo): string {
  return [o.customerName.trim(), ...addressLines(o), `Phone: ${displayPhone(o.phone)}`].join("\n");
}
