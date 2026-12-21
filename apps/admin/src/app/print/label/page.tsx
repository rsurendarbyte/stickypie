import { notFound } from "next/navigation";
import { SUPPORT_PHONE } from "@stickypie/shared";
import { getAdminDriver } from "@/lib/data";
import LabelSheet from "./label-sheet";
import { labelOf } from "./labels";

export const dynamic = "force-dynamic";

export const metadata = { title: "Address labels" };

/** Labels for the orders ticked in the list (/print/label?id=…&id=…). */
export default async function AddressLabelsPage({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
  const { id } = await searchParams;
  const wanted = new Set([id ?? []].flat());
  if (wanted.size === 0) notFound();
  // one read of the list, not one per order
  const orders = (await (await getAdminDriver()).listOrders()).filter((o) => wanted.has(o.id));
  if (orders.length === 0) notFound();
  return <LabelSheet labels={orders.map(labelOf)} back="/orders" senderPhone={SUPPORT_PHONE} />;
}
