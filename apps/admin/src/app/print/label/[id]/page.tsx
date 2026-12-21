import { notFound } from "next/navigation";
import { SUPPORT_PHONE } from "@stickypie/shared";
import { getAdminDriver } from "@/lib/data";
import LabelSheet from "../label-sheet";
import { labelOf } from "../labels";

export const dynamic = "force-dynamic";

export const metadata = { title: "Address label" };

/** Address label for one parcel. */
export default async function AddressLabelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await (await getAdminDriver()).getOrder(id);
  if (!order) notFound();
  return <LabelSheet labels={[labelOf(order)]} back={`/orders/${order.id}`} senderPhone={SUPPORT_PHONE} />;
}
