import { notFound } from "next/navigation";
import { SUPPORT_PHONE, orderCode } from "@stickypie/shared";
import { addressLines, displayPhone } from "@/lib/address";
import { getAdminDriver } from "@/lib/data";
import LabelSheet from "./label-sheet";

export const dynamic = "force-dynamic";

export const metadata = { title: "Address label" };

/** Address label for the parcel: who it goes to, their phone, and who sent it. */
export default async function AddressLabelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await (await getAdminDriver()).getOrder(id);
  if (!order) notFound();

  return (
    <LabelSheet
      orderId={order.id}
      code={orderCode(order.id)}
      name={order.customerName}
      lines={addressLines(order)}
      pincode={order.pincode}
      phone={displayPhone(order.phone)}
      senderPhone={SUPPORT_PHONE}
    />
  );
}
