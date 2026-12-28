import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, Eye, ImageUp, Printer } from "lucide-react";
import { formatDateTime, formatINR, isPosterItem, needsArtwork, orderCode, orderPromo, posterSizeLabel } from "@stickypie/shared";
import AddressTools from "@/components/address-tools";
import { shipToOf } from "@/lib/address";
import AvatarOrderPrompts from "@/components/avatar-order-prompts";
import { avatarPoseSets } from "@/lib/avatar-prompts";
import FinishedStickers from "@/components/finished-stickers";
import OrderActions from "@/components/order-actions";
import PaymentReminder from "@/components/payment-reminder";
import OwnPostersDelete from "@/components/own-posters-delete";
import ShiprocketPanel from "@/components/shiprocket-panel";
import PrintJobPanel from "@/components/print-job-panel";
import { shiprocketConfig } from "@/lib/shiprocket";
import StatusBadge from "@/components/status-badge";
import { getAdminDriver } from "@/lib/data";
import { supabaseConfigured, webUrl } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase";
import { SpecDetails, SpecDownload, SpecThumb } from "@/components/spec-print-file";
import PuzzleDownload from "@/components/puzzle-download";
import { isPuzzleLine } from "@stickypie/shared/wall-sheets";
import { imageDownloadHref, imageSrc } from "@/lib/img";

export const dynamic = "force-dynamic";

export const metadata = { title: "Order" };

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const driver = await getAdminDriver();
  const order = await driver.getOrder(id);
  const ownPosterDays = (await driver.getSettings()).ownPosterDays;
  if (!order) notFound();
  // Avatar lines: each style's pose sets for the AI prompts (only when there are any).
  const avatarStyles = order.items.some((i) => i.customSpec?.kind === "avatar")
    ? (await driver.getSettings()).avatarStyles
    : [];
  // "View as customer": the storefront opens the order for an admin's token.
  const viewToken = supabaseConfigured()
    ? ((await (await createServerSupabase()).auth.getSession()).data.session?.access_token ?? "")
    : "";

  return (
    <div className="mx-auto w-full max-w-[1400px]">
      <Link
        href="/orders"
        className="inline-flex items-center gap-1.5 text-xs text-fog transition-colors hover:text-snow"
      >
        <ArrowLeft className="size-3.5" /> All orders
      </Link>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">{orderCode(order.id)}</h1>
        <StatusBadge status={order.status} />
        <span className="text-xs text-fog">Placed {formatDateTime(order.createdAt)}</span>
        <span className="ml-auto flex flex-wrap gap-2">
          <form method="post" action={`${webUrl()}/api/admin-view`} target="_blank">
            <input type="hidden" name="orderId" value={order.id} />
            <input type="hidden" name="token" value={viewToken} />
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-ink2 px-3 text-xs font-semibold text-snow transition-colors hover:border-brand/50 hover:text-brand"
            >
              <Eye className="size-4" /> View as customer
            </button>
          </form>
          <a
            href={`/print/stickers/${order.id}`}
            target="_blank"
            rel="noopener"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-ink2 px-3 text-xs font-semibold text-snow transition-colors hover:border-brand/50 hover:text-brand"
          >
            <Printer className="size-4" /> Print sticker card
          </a>
          {order.feedbackToken && (
            <a
              href={`/print/thanks/${order.id}`}
              target="_blank"
              rel="noopener"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-ink2 px-3 text-xs font-semibold text-snow transition-colors hover:border-brand/50 hover:text-brand"
            >
              <Printer className="size-4" /> Print thank-you card
            </a>
          )}
        </span>
      </div>

      <div className="mt-5">
        <OrderActions order={order} />
        {/* Unpaid Razorpay order: its reminder link can still be paid days later. */}
        {(order.status === "pending" || order.status === "failed") &&
          order.paymentProvider === "razorpay" &&
          order.cfOrderId && <PaymentReminder order={order} />}
      </div>
      <PrintJobPanel order={order} webUrl={webUrl()} />
      <ShiprocketPanel order={order} ready={shiprocketConfig() !== null} />

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <section className="rounded-2xl border border-line bg-ink2 p-5">
          <h2 className="font-display text-lg font-semibold">Items</h2>
          {order.items.some(isPosterItem) && (
            <p className="mt-2 rounded-lg bg-gold/15 px-3 py-2 text-xs font-semibold text-gold">
              Has posters: print on premium poster paper and pack glue dots or double-sided tape.
            </p>
          )}
          <ul className="mt-4 space-y-3">
            {order.items.map((item) => {
              // QR / name stickers we draw from their details; avatar packs we draw by hand.
              const drawn = item.customSpec && item.customSpec.kind !== "avatar" ? item.customSpec : null;
              const avatar = item.customSpec?.kind === "avatar" ? item.customSpec : null;
              return (
              <li key={item.id} className="flex flex-wrap items-center gap-3">
                <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-panel p-1 ring-1 ring-line">
                  {drawn ? (
                    <SpecThumb spec={drawn} />
                  ) : (
                    item.isCustom && !item.imageUrl && <ImageUp className="size-6 text-fog" />
                  )}
                  {item.imageUrl && !drawn && (
                    <img
                      src={imageSrc(item.imageUrl)}
                      alt=""
                      className="sticker-cut-sm max-h-full max-w-full object-contain"
                    />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{item.name}</p>
                  {drawn && (
                    <div className="mt-1 space-y-1.5">
                      <SpecDetails spec={drawn} />
                      <p className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-md bg-mint/15 px-1.5 py-0.5 font-semibold text-mint">
                          Made by us — no upload needed
                        </span>
                        <SpecDownload
                          spec={drawn}
                          fileName={`${orderCode(order.id)} ${item.name}${item.sizeInches ? ` ${item.sizeInches}in` : ""} x${item.quantity}`}
                        />
                      </p>
                    </div>
                  )}
                  {avatar && (
                    <div className="mt-1 space-y-0.5 text-xs">
                      <p className="text-fog">
                        {avatar.pages} packs, one style each
                        {avatar.couple && (
                          <span className="ml-1.5 rounded-md bg-brand/15 px-1.5 py-0.5 font-semibold text-brand">
                            Couple photo
                          </span>
                        )}
                        :
                      </p>
                      <ol className="flex flex-wrap gap-1.5">
                        {avatar.styles.map((style, n) => (
                          <li key={style} className="rounded-full border border-line px-2 py-0.5">
                            <span className="text-fog">#{n + 1}</span> {style}
                          </li>
                        ))}
                      </ol>
                      {avatar.note && (
                        <p>
                          <span className="text-fog">Note:</span> {avatar.note}
                        </p>
                      )}
                      <AvatarOrderPrompts
                        sheets={avatar.styles.map((label) => ({
                          label,
                          poseSets: avatarPoseSets(avatarStyles.find((st) => st.label === label) ?? { label }),
                        }))}
                        note={avatar.note}
                        couple={!!avatar.couple}
                      />
                    </div>
                  )}
                  {needsArtwork(item) && (
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                      {item.customFile ? (
                        <>
                          <span className="rounded-md bg-mint/15 px-1.5 py-0.5 font-semibold text-mint">
                            {avatar ? "Customer photo received" : "Customer artwork received"}
                          </span>
                          <a href={item.imageUrl} target="_blank" rel="noreferrer" className="font-semibold text-snow hover:underline">
                            Open full size
                          </a>
                        </>
                      ) : (
                        <span className="rounded-md bg-gold/15 px-1.5 py-0.5 font-semibold text-gold">
                          {avatar ? "Waiting for customer photo" : "Waiting for customer artwork"}
                        </span>
                      )}
                      <a href={`tel:${order.phone}`} className="font-semibold text-snow hover:underline">
                        Call {order.phone}
                      </a>
                    </p>
                  )}
                  {item.packPosters && (
                    <div className="mt-1 text-xs">
                      <p className="text-fog">Poster pack — print each poster × {item.quantity}:</p>
                      <ol className="mt-1 flex flex-wrap gap-1.5">
                        {item.packPosters.map((poster, n) => (
                          <li key={n}>
                            <a
                              href={poster.imageUrl ? imageSrc(poster.imageUrl) : undefined}
                              target="_blank"
                              rel="noreferrer"
                              title={poster.name}
                              className="flex items-center gap-1.5 rounded-full border border-line py-0.5 pr-2 pl-0.5 hover:border-snow"
                            >
                              {poster.imageUrl && <img src={imageSrc(poster.imageUrl)} alt="" className="h-6 w-4 rounded-sm object-cover" />}
                              <span className="text-fog">#{n + 1}</span> {poster.name.replace(/ — Mini Poster$| Mini Poster$/, "")}
                              <span className="font-semibold text-gold">{posterSizeLabel(poster.inches)}</span>
                              {poster.own && <span className="font-semibold text-brand">{poster.imageUrl ? "Customer's own" : "Customer's own, deleted after delivery"}</span>}
                            </a>
                          </li>
                        ))}
                      </ol>
                      {item.packPosters.some((poster) => poster.own && poster.imageUrl) && (
                        <OwnPostersDelete orderId={order.id} delivered={order.status === "delivered"} deliveredAt={order.deliveredAt} days={ownPosterDays} />
                      )}
                    </div>
                  )}
                  {item.sizeLabel && (
                    <p className="mt-0.5 inline-block rounded-md bg-gold/15 px-1.5 py-0.5 text-xs font-semibold text-gold">
                      Size {item.sizeLabel}
                    </p>
                  )}
                  <p className="text-xs text-fog">
                    {formatINR(item.unitPrice)} × {item.quantity}
                  </p>
                </div>
                <span className="text-sm font-semibold tabular-nums">
                  {formatINR(item.unitPrice * item.quantity)}
                </span>
                {item.imageUrl && !drawn && isPuzzleLine(item) && item.sizeInches ? (
                  <PuzzleDownload imageUrl={item.imageUrl} name={item.name} cardInches={item.sizeInches} />
                ) : item.imageUrl && !drawn && (
                  <a
                    href={imageDownloadHref(
                      item.imageUrl,
                      item.sizeInches ? `${item.name} ${item.sizeInches}in` : item.name
                    )}
                    download
                    aria-label={`Download ${item.name} image`}
                    title="Download image"
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-fog transition-colors hover:bg-white/10 hover:text-snow"
                  >
                    <Download className="size-4" />
                  </a>
                )}
                {avatar && (
                  <FinishedStickers
                    orderId={order.id}
                    itemId={item.id}
                    pages={avatar.pages}
                    initial={item.finishedFiles}
                  />
                )}
              </li>
              );
            })}
          </ul>
          <div className="mt-5 space-y-1.5 border-t border-line pt-4 text-sm">
            <div className="flex justify-between text-fog">
              <span>Subtotal</span>
              <span className="text-snow tabular-nums">{formatINR(order.subtotal)}</span>
            </div>
            {order.discountAmount > 0 && (
              <div className="flex justify-between text-fog">
                <span>Discount{order.discountCode ? ` · ${order.discountCode}` : ""}</span>
                <span className="text-mint tabular-nums">−{formatINR(order.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-fog">
              <span>Shipping</span>
              <span className="text-snow tabular-nums">
                {order.shippingFee === 0 ? "FREE" : formatINR(order.shippingFee)}
              </span>
            </div>
            {order.gstAmount != null && order.gstAmount > 0 && (
              <div className="flex justify-between text-fog">
                <span>GST ({order.gstRate}%)</span>
                <span className="text-snow tabular-nums">{formatINR(order.gstAmount)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-line pt-2 text-base font-bold">
              <span>Total</span>
              <span className="tabular-nums">{formatINR(order.total)}</span>
            </div>
          </div>
        </section>

        <div className="space-y-5">
          <section className="rounded-2xl border border-line bg-ink2 p-5">
            <h2 className="font-display text-lg font-semibold">Customer</h2>
            <p className="mt-3 text-sm leading-relaxed text-fog">
              <span className="font-medium text-snow">{order.customerName}</span>
              <br />
              {order.email}
              <br />
              {order.phone}
            </p>
            <p className="mt-4 text-xs font-semibold tracking-wide text-fog uppercase">
              Ship to
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-fog">
              {order.address1}
              {order.address2 ? (
                <>
                  <br />
                  {order.address2}
                </>
              ) : null}
              <br />
              {order.city}, {order.state} — {order.pincode}
            </p>
            <div className="mt-4">
              <AddressTools shipTo={shipToOf(order)} />
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-ink2 p-5">
            <h2 className="font-display text-lg font-semibold">Payment</h2>
            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-fog">Provider</dt>
                <dd>{orderPromo(order)
                  ? `Free · ${orderPromo(order)} promo`
                  : order.paymentProvider === "cashfree"
                    ? "Cashfree"
                    : order.paymentProvider === "razorpay"
                      ? "Razorpay"
                      : "Simulator (dev)"}</dd>
              </div>
              {order.cfOrderId && (
                <div className="flex justify-between gap-3">
                  <dt className="text-fog">Gateway order</dt>
                  <dd className="truncate">{order.cfOrderId}</dd>
                </div>
              )}
              {order.cfPaymentId && (
                <div className="flex justify-between gap-3">
                  <dt className="text-fog">Payment ID</dt>
                  <dd className="truncate">{order.cfPaymentId}</dd>
                </div>
              )}
              {order.paidAt && (
                <div className="flex justify-between">
                  <dt className="text-fog">Paid at</dt>
                  <dd>{formatDateTime(order.paidAt)}</dd>
                </div>
              )}
              {order.paymentNote && (
                <p className="mt-2 rounded-lg bg-panel px-3 py-2 text-xs text-fog">
                  {order.paymentNote}
                </p>
              )}
            </dl>
          </section>

          {(order.packedAt || order.shippedAt || order.deliveredAt) && (
            <section className="rounded-2xl border border-line bg-ink2 p-5">
              <h2 className="font-display text-lg font-semibold">Fulfilment</h2>
              <dl className="mt-3 space-y-1.5 text-sm">
                {(
                  [
                    ["Packed", order.packedAt],
                    ["Shipped", order.shippedAt],
                    ["Delivered", order.deliveredAt],
                  ] as const
                ).map(([label, at]) =>
                  at ? (
                    <div key={label} className="flex justify-between">
                      <dt className="text-fog">{label}</dt>
                      <dd>{formatDateTime(at)}</dd>
                    </div>
                  ) : null
                )}
                {order.courier && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-fog">Courier</dt>
                    <dd className="truncate">
                      {order.courier} · {order.trackingNumber}
                    </dd>
                  </div>
                )}
                {order.trackingUrl && (
                  <a
                    href={order.trackingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate text-xs text-brand hover:underline"
                  >
                    {order.trackingUrl}
                  </a>
                )}
              </dl>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
