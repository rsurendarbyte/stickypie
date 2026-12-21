import { orderCode, type Order } from "@stickypie/shared";
import { addressLines, displayPhone } from "@/lib/address";

export type LabelData = { id: string; code: string; name: string; lines: string[]; phone: string };

export function labelOf(order: Order): LabelData {
  return { id: order.id, code: orderCode(order.id), name: order.customerName, lines: addressLines(order), phone: displayPhone(order.phone) };
}
