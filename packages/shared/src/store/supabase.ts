import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AdminStats,
  CategoryInput,
  DataDriver,
  ListProductsOpts,
  NewOrderInput,
  Order,
  Product,
  ProductInput,
} from "../types";
import {
  productToRow,
  rowToCategory,
  rowToOrder,
  rowToProduct,
} from "./mappers";
import { CUSTOM_STICKER_BUCKET } from "../custom";
import { rowToSettings, settingsToRow, type StoreSettings } from "../shipping";
import { rowToFeatures, type FeatureFlags } from "../features";
import { rowToHomePage, type HomePage } from "../home-page";
import { rowToWallCosts, type WallCosts } from "../wall-costs";
import { rowToTrendWalls } from "../trend-walls";
import { rowToHomeRails, type HomeRail } from "../home-rails";
import { rowToFestivals, type Festival } from "../festivals";
import {
  REVIEW_PHOTO_BUCKET,
  rowToContact,
  rowToContactReply,
  rowToReview,
  type ContactInput,
  type NewReviewInput,
  type ReviewStatus,
} from "../feedback";
import { rowToCoupon, type NewCouponInput, puzzlePercentFrom } from "../thanks";
import { promosFrom, type Promo } from "../promos";

function friendly(error: { code?: string; message: string }): Error {
  if (error.code === "23505") {
    return new Error("That slug is already in use — pick another one");
  }
  return new Error(error.message);
}


export type SupabaseDriverOptions = {
  /**
   * Admin only. Products come back with `imageUrl` = the private print file
   * (product_files.master_url) instead of the public display picture, and
   * orders with each line's print file. Saving a product puts its master in
   * product_files and the display picture in products.image_url.
   */
  masters?: boolean;
};

/** An image address without its host: r2.dev and stickers.stickypie.in serve the same keys. */
function imageKey(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url, "https://x.invalid").pathname;
  } catch {
    return null;
  }
}

/** The master already lives at a private address (m/<random>), or is a rendition, not a master. */
export const isPrivateMaster = (url: string) => /\/m\/[a-f0-9]{24,}\.[a-z0-9]+$/i.test(url);
const isRendition = (url: string) => /\/(display|thumbs|tiny|zoom)\//.test(url);

/**
 * Supabase-backed driver. Pass a server-side client:
 *  - storefront: a service-role client (order writes bypass RLS),
 *  - admin app: the signed-in admin's client (RLS enforces admin-only writes),
 *    with { masters: true }.
 */
export function createSupabaseDriver(client: SupabaseClient, options: SupabaseDriverOptions = {}): DataDriver {
  const masters = Boolean(options.masters);
  const PRODUCT_SELECT = masters ? "*, product_files(master_url)" : "*";

  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  function toProduct(r: any): Product {
    const product = rowToProduct(r);
    if (!masters) return product;
    const files = Array.isArray(r.product_files) ? r.product_files[0] : r.product_files;
    return files?.master_url ? { ...product, imageUrl: files.master_url } : product;
  }

  /**
   * Swaps each order line's picture for its print file: by the poster's / product's
   * id when the order saved it, else by the address it saved (the display picture
   * today, the old public master on older orders). Custom uploads stay as they are.
   */
  async function withPrintFiles<T extends Order | null>(order: T): Promise<T>;
  async function withPrintFiles(orders: Order[]): Promise<Order[]>;
  async function withPrintFiles(input: Order | Order[] | null): Promise<Order | Order[] | null> {
    const list = Array.isArray(input) ? input : input ? [input] : [];
    if (!list.length) return input;
    const { data, error } = await client
      .from("product_files")
      .select("product_id, master_url, source_url, products(image_url, display_url)");
    if (error || !data?.length) return input;
    const byId = new Map<string, string>();
    const byKey = new Map<string, string>();
    for (const row of data as unknown as {
      product_id: string;
      master_url: string;
      source_url: string | null;
      products: { image_url: string | null; display_url: string | null } | { image_url: string | null; display_url: string | null }[] | null;
    }[]) {
      byId.set(row.product_id, row.master_url);
      const product = Array.isArray(row.products) ? row.products[0] : row.products;
      for (const url of [row.source_url, product?.image_url, product?.display_url]) {
        const key = imageKey(url);
        if (key && !byKey.has(key)) byKey.set(key, row.master_url);
      }
    }
    const fileFor = (url: string, productId?: string | null) =>
      (productId && byId.get(productId)) || byKey.get(imageKey(url) ?? "") || url;
    const resolved = list.map((order) => ({
      ...order,
      items: order.items.map((item) => {
        if (item.isCustom) return item;
        const packPosters = item.packPosters?.map((p) => (p.own ? p : { ...p, imageUrl: fileFor(p.imageUrl, p.productId) })) ?? null;
        // A wall line's picture is its first poster's, not the wall product's own.
        const imageUrl = item.imageUrl ? fileFor(item.imageUrl, packPosters?.length ? null : item.productId) : item.imageUrl;
        return { ...item, imageUrl, packPosters };
      }),
    }));
    return Array.isArray(input) ? resolved : resolved[0];
  }

  /** Admin save: the master goes to product_files, products.image_url gets the public display picture. */
  async function saveProduct(id: string | null, input: Partial<ProductInput>): Promise<Product> {
    const row = productToRow(input);
    const master = masters && input.imageUrl && !isRendition(input.imageUrl) ? input.imageUrl : null;
    if (master) {
      let display = input.displayUrl ?? null;
      if (!display && id) {
        const { data } = await client.from("products").select("display_url").eq("id", id).maybeSingle();
        display = (data?.display_url as string | null) ?? null;
      }
      // No display picture yet (R2 down): the card thumbnail, never the master.
      row.image_url = display ?? input.thumbUrl ?? input.imageUrl;
    }
    const query = id
      ? client.from("products").update(row).eq("id", id).select().single()
      : client.from("products").insert(row).select().single();
    const { data, error } = await query;
    if (error) throw friendly(error);
    if (!master) return masters ? (await getProductRow(data.id)) ?? rowToProduct(data) : rowToProduct(data);
    const { error: filesError } = await client.from("product_files").upsert(
      {
        product_id: data.id,
        master_url: master,
        ...(input.masterSourceUrl ? { source_url: input.masterSourceUrl } : {}),
      },
      { onConflict: "product_id" }
    );
    if (filesError) throw new Error(`Saved, but the print file wasn't recorded: ${filesError.message}`);
    return (await getProductRow(data.id)) ?? rowToProduct(data);
  }

  async function getProductRow(id: string): Promise<Product | null> {
    const { data, error } = await client.from("products").select(PRODUCT_SELECT).eq("id", id).maybeSingle();
    if (error) throw friendly(error);
    return data ? toProduct(data) : null;
  }

  /**
   * Deletes an order's own posters. A browser can send the same picture for a second
   * order, so a file another order still needs stays until that one is finished with.
   */
  async function clearOwnPosters(order: Order) {
    const urls = [...new Set(order.items.flatMap((item) => item.packPosters ?? []).flatMap((p) => (p.own && p.imageUrl ? [p.imageUrl] : [])))];
    if (!urls.length) return;
    const unused: string[] = [];
    for (const url of urls) {
      const { data, error } = await client
        .from("order_items")
        .select("order_id, orders!inner(status)")
        .contains("pack_posters", JSON.stringify([{ image_url: url }]))
        .neq("order_id", order.id)
        .in("orders.status", ["pending", "paid", "packed", "shipped"]);
      if (error) throw error;
      if (!data.length) unused.push(url.split(`/${CUSTOM_STICKER_BUCKET}/`)[1]);
    }
    if (unused.length) {
      const { data, error } = await client.storage.from(CUSTOM_STICKER_BUCKET).remove(unused);
      if (error) throw error;
      // Storage answers a refused delete with an empty list, not an error.
      if (data.length < unused.length) throw new Error("The pictures could not be deleted.");
    }
    const { error } = await client.rpc("clear_own_posters", { p_order_id: order.id });
    if (error) throw error;
  }

  /** Own posters past their days after delivery. There's no timer on this site, so any order's next status change clears them. */
  async function clearDueOwnPosters() {
    const { data: settings, error: settingsError } = await client.from("store_settings").select("own_poster_days").eq("id", 1).single();
    if (settingsError) throw settingsError;
    const cutoff = new Date(Date.now() - settings.own_poster_days * 86_400_000).toISOString();
    const { data, error } = await client
      .from("order_items")
      .select("order_id, pack_posters, orders!inner(status, delivered_at)")
      .contains("pack_posters", JSON.stringify([{ own: true }]))
      .eq("orders.status", "delivered")
      .lte("orders.delivered_at", cutoff);
    if (error) throw error;
    const due = data.filter((item) => item.pack_posters.some((p: { own?: boolean; image_url?: string }) => p.own && p.image_url));
    for (const id of new Set(due.map((item) => item.order_id))) await clearOwnPosters(await getOrderOrThrow(id));
  }

  /** The features column also holds the home page, so a save must keep what it isn't changing. */
  async function savedFeatures() {
    const { data, error } = await client.from("store_settings").select("features").eq("id", 1).single();
    if (error) throw friendly(error);
    return (data?.features ?? {}) as Record<string, unknown>;
  }

  /**
   * Deletes a review's photo from storage (no-op without one). A whole-order
   * review shares one photo across several reviews — the file is only removed
   * once no other review still uses it.
   */
  async function removeReviewPhoto(reviewId: string) {
    const { data } = await client.from("product_reviews").select("photo_path").eq("id", reviewId).maybeSingle();
    const path = data?.photo_path as string | null | undefined;
    if (!path) return;
    const { count } = await client
      .from("product_reviews")
      .select("id", { count: "exact", head: true })
      .eq("photo_path", path)
      .neq("id", reviewId);
    if ((count ?? 0) > 0) return;
    const { error } = await client.storage.from(REVIEW_PHOTO_BUCKET).remove([path]);
    if (error) throw new Error(`Couldn't remove the review photo: ${error.message}`);
  }

  async function getOrder(id: string): Promise<Order | null> {
    const { data, error } = await client
      .from("orders")
      .select("*, order_items(*)")
      .eq("id", id)
      .maybeSingle();
    if (error) throw friendly(error);
    const order = data ? rowToOrder(data) : null;
    return masters ? withPrintFiles(order) : order;
  }

  async function getOrderOrThrow(id: string): Promise<Order> {
    const order = await getOrder(id);
    if (!order) throw new Error("Order not found");
    return order;
  }

  return {
    async listCategories() {
      const { data, error } = await client
        .from("categories")
        .select("*")
        .order("sort", { ascending: true })
        .order("name", { ascending: true });
      if (error) throw friendly(error);
      return (data ?? []).map(rowToCategory);
    },

    async createCategory(input: CategoryInput) {
      const { data, error } = await client
        .from("categories")
        .insert({ name: input.name, slug: input.slug, sort: input.sort })
        .select()
        .single();
      if (error) throw friendly(error);
      return rowToCategory(data);
    },

    async updateCategory(id, input) {
      const { data, error } = await client
        .from("categories")
        .update(input)
        .eq("id", id)
        .select()
        .single();
      if (error) throw friendly(error);
      return rowToCategory(data);
    },

    async deleteCategory(id) {
      const { error } = await client.from("categories").delete().eq("id", id);
      if (error) throw friendly(error);
    },

    async listProducts(opts: ListProductsOpts = {}) {
      let categoryId: string | null = null;
      if (opts.categorySlug) {
        const { data: cat, error } = await client
          .from("categories")
          .select("id")
          .eq("slug", opts.categorySlug)
          .maybeSingle();
        if (error) throw friendly(error);
        if (!cat) return [];
        categoryId = cat.id;
      }
      let query = client.from("products").select(PRODUCT_SELECT).order("created_at", { ascending: false });
      if (opts.activeOnly) query = query.eq("is_active", true);
      if (categoryId) query = query.contains("category_ids", [categoryId]);
      if (opts.q) query = query.ilike("name", `%${opts.q}%`);
      const { data, error } = await query;
      if (error) throw friendly(error);
      return (data ?? []).map(toProduct);
    },

    async getProductBySlug(slug) {
      const { data, error } = await client
        .from("products")
        .select(PRODUCT_SELECT)
        .eq("slug", slug)
        .maybeSingle();
      if (error) throw friendly(error);
      return data ? toProduct(data) : null;
    },

    getProductById: getProductRow,

    async getProductsByIds(ids) {
      if (ids.length === 0) return [];
      const { data, error } = await client.from("products").select(PRODUCT_SELECT).in("id", ids);
      if (error) throw friendly(error);
      return (data ?? []).map(toProduct);
    },

    createProduct: (input: ProductInput) => saveProduct(null, input),

    updateProduct: (id, input) => saveProduct(id, input),

    async deleteProduct(id) {
      const { error } = await client.from("products").delete().eq("id", id);
      if (error) throw friendly(error);
    },

    async createOrder(input: NewOrderInput) {
      const { data: orderRow, error } = await client
        .from("orders")
        .insert({
          status: "pending",
          customer_name: input.customer.name,
          email: input.customer.email,
          phone: input.customer.phone,
          address1: input.customer.address1,
          address2: input.customer.address2,
          city: input.customer.city,
          state: input.customer.state,
          pincode: input.customer.pincode,
          subtotal: input.subtotal,
          shipping_fee: input.shippingFee,
          gst_amount: input.gstAmount,
          gst_rate: input.gstRate,
          discount_amount: input.discountAmount,
          discount_code: input.discountCode,
          total: input.total,
          payment_provider: input.paymentProvider,
          ...(input.userId ? { user_id: input.userId } : {}),
        })
        .select()
        .single();
      if (error) throw friendly(error);
      const items = input.items.map((item) => ({
        order_id: orderRow.id,
        product_id: item.productId,
        name: item.name,
        unit_price: item.unitPrice,
        quantity: item.quantity,
        image_url: item.imageUrl,
        // Every row carries every column: a bulk insert fills a column some
        // rows leave out with null (not its default), which breaks mixed
        // custom + regular orders on the not-null is_custom.
        size_inches: item.sizeInches ?? null,
        size_label: item.sizeInches != null ? item.sizeLabel : null,
        is_custom: Boolean(item.isCustom),
        custom_ref: item.isCustom ? (item.customRef ?? null) : null,
        custom_spec: item.isCustom ? (item.customSpec ?? null) : null,
        pack_posters: item.packPosters?.length
          ? item.packPosters.map((p) => ({
              name: p.name,
              image_url: p.imageUrl,
              inches: p.inches,
              ...(p.own ? { own: true } : {}),
              ...(p.productId ? { product_id: p.productId } : {}),
            }))
          : null,
      }));
      const { error: itemsError } = await client.from("order_items").insert(items);
      if (itemsError) {
        // Don't leave an empty pending order behind.
        await client.from("orders").delete().eq("id", orderRow.id);
        throw friendly(itemsError);
      }
      return getOrderOrThrow(orderRow.id);
    },

    getOrder,

    async getOrderByPrintToken(token: string) {
      if (!token) return null;
      const { data, error } = await client
        .from("orders")
        .select("*, order_items(*)")
        .eq("print_token", token)
        .maybeSingle();
      if (error) throw friendly(error);
      // The printing person gets the real print files (the storefront's
      // service-role client can read product_files; the page proxies them).
      return withPrintFiles(data ? rowToOrder(data) : null);
    },

    async setPrintToken(id: string, token: string | null) {
      const { error } = await client.from("orders").update({ print_token: token }).eq("id", id);
      if (error) throw friendly(error);
    },

    async listOrders(opts = {}) {
      let query = client
        .from("orders")
        .select("*, order_items(*)")
        .order("created_at", { ascending: false });
      if (opts.status) query = query.eq("status", opts.status);
      if (opts.limit) query = query.limit(opts.limit);
      const { data, error } = await query;
      if (error) throw friendly(error);
      const orders = (data ?? []).map(rowToOrder);
      return masters ? withPrintFiles(orders) : orders;
    },

    async markOrderPaid(id, info = {}) {
      const { error } = await client.rpc("confirm_order_paid", {
        p_order_id: id,
        p_payment_id: info.paymentId ?? null,
        p_note: info.note ?? null,
      });
      if (error) throw friendly(error);
      return getOrderOrThrow(id);
    },

    async markOrderFailed(id, note) {
      const { error } = await client
        .from("orders")
        .update({ status: "failed", payment_note: note ?? null })
        .eq("id", id)
        .eq("status", "pending");
      if (error) throw friendly(error);
      return getOrderOrThrow(id);
    },

    async updateOrderStatus(id, status, shipment) {
      const allowedFrom: Record<string, string> = {
        packed: "paid",
        shipped: "packed",
        delivered: "shipped",
      };
      const current = await getOrderOrThrow(id);
      if (current.status !== allowedFrom[status]) {
        throw new Error(`Cannot mark a "${current.status}" order as "${status}"`);
      }
      // packed_at / shipped_at / delivered_at are stamped by a database trigger.
      const changes: Record<string, unknown> = { status };
      if (status === "shipped" && shipment) {
        changes.courier = shipment.courier;
        changes.tracking_number = shipment.trackingNumber;
        changes.tracking_url = shipment.trackingUrl;
      }
      const { error } = await client.from("orders").update(changes).eq("id", id);
      if (error) throw friendly(error);
      // The order has moved on whatever happens here, so a failed cleanup is only logged.
      await clearDueOwnPosters().catch((err) => console.error("[own-posters] not deleted", err));
      return getOrderOrThrow(id);
    },

    async clearOwnPosters(id) {
      await clearOwnPosters(await getOrderOrThrow(id));
    },

    async cancelOrder(id) {
      const { error } = await client.rpc("cancel_order", { p_order_id: id });
      if (error) throw friendly(error);
      return getOrderOrThrow(id);
    },

    async setCfOrderId(id, cfOrderId) {
      const { error } = await client.from("orders").update({ cf_order_id: cfOrderId }).eq("id", id);
      if (error) throw friendly(error);
    },

    async linkCartToOrder(token, orderId, userId) {
      const { error } = await client
        .from("carts")
        .update({ order_id: orderId, ...(userId ? { user_id: userId } : {}) })
        .eq("token", token)
        .eq("status", "pending");
      if (error) throw friendly(error);
    },

    async setPaymentNote(id, note, paymentId) {
      const changes: Record<string, unknown> = { payment_note: note };
      if (paymentId) changes.cf_payment_id = paymentId;
      const { error } = await client.from("orders").update(changes).eq("id", id);
      if (error) throw friendly(error);
    },

    async setShipmentRefs(id, refs) {
      const changes: Record<string, unknown> = {};
      if (refs.shiprocketOrderId !== undefined) changes.shiprocket_order_id = refs.shiprocketOrderId;
      if (refs.shiprocketShipmentId !== undefined) changes.shiprocket_shipment_id = refs.shiprocketShipmentId;
      if (refs.labelUrl !== undefined) changes.shipping_label_url = refs.labelUrl;
      if (refs.courier !== undefined) changes.courier = refs.courier;
      if (refs.trackingNumber !== undefined) changes.tracking_number = refs.trackingNumber;
      if (refs.trackingUrl !== undefined) changes.tracking_url = refs.trackingUrl;
      const { error } = await client.from("orders").update(changes).eq("id", id);
      if (error) throw friendly(error);
    },

    async setCourierStatus(id, status) {
      const { error } = await client
        .from("orders")
        .update({ courier_status: status, courier_status_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw friendly(error);
    },

    async findOrderForShipment(ref) {
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (ref.orderId && uuid.test(ref.orderId)) {
        const order = await getOrder(ref.orderId);
        if (order) return order;
      }
      for (const [column, value] of [
        ["shiprocket_order_id", ref.shiprocketOrderId],
        ["tracking_number", ref.awb],
      ] as const) {
        if (!value) continue;
        const { data } = await client.from("orders").select("id").eq(column, value).limit(1);
        if (data?.[0]) return getOrder(data[0].id);
      }
      return null;
    },

    async claimGuestOrders(email, userId) {
      // Exact match, any case: older guest orders kept the email as typed.
      // PostgREST reads "*" as a wildcard too, so an email with one is matched exactly.
      const exact = email.replace(/[\\%_]/g, (c) => `\\${c}`);
      const pending = client.from("orders").update({ user_id: userId }).is("user_id", null);
      const { data, error } = await (email.includes("*") ? pending.eq("email", email) : pending.ilike("email", exact)).select("id");
      if (error) throw friendly(error);
      return data?.length ?? 0;
    },

    async listOrdersByCode(code) {
      const like = code.replace(/[\\%_]/g, (c) => `\\${c}`);
      const { data, error } = await client
        .from("orders")
        .select("*")
        .or(`discount_code.eq.${code},discount_code.like.${like}:*`)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw friendly(error);
      return (data ?? []).map(rowToOrder);
    },

    async discountCodeTaken(code) {
      const { data, error } = await client
        .from("orders")
        .select("id")
        .eq("discount_code", code)
        .in("status", ["paid", "packed", "shipped", "delivered"])
        .limit(1);
      if (error) throw friendly(error);
      return (data?.length ?? 0) > 0;
    },

    async discountCodeUsed(code, by) {
      // Exact email match, any case (\ % _ escaped, so an email with "_" still
      // finds its own orders), or the same last 10 phone digits.
      const email = by.email.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
      const phone = by.phone.replace(/\D/g, "").slice(-10);
      if (!email && phone.length !== 10) return false;
      const used = () =>
        client
          .from("orders")
          .select("id")
          .eq("discount_code", code)
          .in("status", ["paid", "packed", "shipped", "delivered"]);
      const [byEmail, byPhone] = await Promise.all([
        email ? used().ilike("email", email).limit(1) : null,
        phone.length === 10 ? used().like("phone", `%${phone}`).limit(1) : null,
      ]);
      for (const res of [byEmail, byPhone]) {
        if (res?.error) throw friendly(res.error);
        if ((res?.data?.length ?? 0) > 0) return true;
      }
      return false;
    },

    async listPendingOrdersForUser(userId, sinceIso) {
      const { data, error } = await client
        .from("orders")
        .select("*, order_items(*)")
        .eq("user_id", userId)
        .eq("status", "pending")
        .neq("payment_provider", "simulator")
        .gte("created_at", sinceIso)
        .order("created_at", { ascending: false })
        .limit(5);
      if (error) throw friendly(error);
      return (data ?? []).map(rowToOrder);
    },

    async getSettings() {
      const { data, error } = await client.from("store_settings").select("*").eq("id", 1).maybeSingle();
      // Table missing (migration not applied yet) → built-in defaults.
      if (error) return rowToSettings(null);
      return rowToSettings(data);
    },

    async updateSettings(settings: StoreSettings) {
      const { data, error } = await client
        .from("store_settings")
        .update(settingsToRow(settings))
        .eq("id", 1)
        .select()
        .single();
      if (error) throw friendly(error);
      return rowToSettings(data);
    },

    async getHomeRails() {
      const { data, error } = await client.from("store_settings").select("home_rails").eq("id", 1).maybeSingle();
      if (error) return rowToHomeRails(null);
      return rowToHomeRails(data?.home_rails);
    },

    async updateHomeRails(rails: HomeRail[]) {
      const { data, error } = await client
        .from("store_settings")
        .update({ home_rails: rails })
        .eq("id", 1)
        .select("home_rails")
        .single();
      if (error) throw friendly(error);
      return rowToHomeRails(data.home_rails);
    },

    async getFestivals() {
      const { data, error } = await client.from("store_settings").select("festivals").eq("id", 1).maybeSingle();
      // column missing (migration not run yet) or no row → the built-in list
      if (error) return rowToFestivals(null);
      return rowToFestivals(data?.festivals);
    },

    async updateFestivals(festivals: Festival[]) {
      const { data, error } = await client
        .from("store_settings")
        .update({ festivals })
        .eq("id", 1)
        .select("festivals")
        .single();
      if (error) throw friendly(error);
      return rowToFestivals(data.festivals);
    },

    async replaceCustomFile(orderId: string, itemId: string, path: string, url: string) {
      const { error } = await client
        .from("order_items")
        .update({ custom_file: path, image_url: url })
        .eq("id", itemId)
        .eq("order_id", orderId)
        .eq("is_custom", true);
      if (error) throw friendly(error);
    },

    async setFinishedFiles(orderId: string, itemId: string, urls: string[]) {
      // Admins can't update order lines directly (RLS); this RPC checks is_admin().
      const { error } = await client.rpc("admin_set_finished_files", {
        p_order_id: orderId,
        p_item_id: itemId,
        p_files: urls,
      });
      if (error) throw friendly(error);
    },

    async getFeatures() {
      const { data, error } = await client.from("store_settings").select("features").eq("id", 1).maybeSingle();
      if (error) return rowToFeatures(null);
      return rowToFeatures(data?.features);
    },

    async updateFeatures(flags: FeatureFlags) {
      const { data, error } = await client
        .from("store_settings")
        .update({ features: { ...(await savedFeatures()), ...flags } })
        .eq("id", 1)
        .select("features")
        .single();
      if (error) throw friendly(error);
      return rowToFeatures(data.features);
    },

    async getWallCosts() {
      const { data, error } = await client.from("store_settings").select("features").eq("id", 1).maybeSingle();
      if (error) return rowToWallCosts(null);
      return rowToWallCosts(data?.features?.wallCosts);
    },

    async updateWallCosts(costs: WallCosts) {
      const { data, error } = await client
        .from("store_settings")
        .update({ features: { ...(await savedFeatures()), wallCosts: costs } })
        .eq("id", 1)
        .select("features")
        .single();
      if (error) throw error;
      return rowToWallCosts(data.features?.wallCosts);
    },

    async getTrendWalls() {
      const { data, error } = await client.from("store_settings").select("features").eq("id", 1).maybeSingle();
      if (error) return rowToTrendWalls(null);
      return rowToTrendWalls(data?.features?.trendWalls);
    },

    async updateTrendWallsPrompt(prompt: string) {
      const saved = await savedFeatures();
      const trendWalls = { ...rowToTrendWalls(saved.trendWalls), prompt };
      const { data, error } = await client
        .from("store_settings")
        .update({ features: { ...saved, trendWalls } })
        .eq("id", 1)
        .select("features")
        .single();
      if (error) throw error;
      return rowToTrendWalls(data.features?.trendWalls);
    },

    async getPuzzlePercent() {
      const { data, error } = await client.from("store_settings").select("features").eq("id", 1).maybeSingle();
      return puzzlePercentFrom(error ? null : data?.features);
    },

    async updatePuzzlePercent(percent: number) {
      const { data, error } = await client
        .from("store_settings")
        .update({ features: { ...(await savedFeatures()), puzzlePercent: percent } })
        .eq("id", 1)
        .select("features")
        .single();
      if (error) throw friendly(error);
      return puzzlePercentFrom(data.features);
    },

    async getPromos() {
      const { data, error } = await client.from("store_settings").select("features").eq("id", 1).maybeSingle();
      return promosFrom(error ? null : data?.features);
    },

    async updatePromos(promos: Promo[]) {
      const { data, error } = await client
        .from("store_settings")
        .update({ features: { ...(await savedFeatures()), promos } })
        .eq("id", 1)
        .select("features")
        .single();
      if (error) throw friendly(error);
      return promosFrom(data.features);
    },

    async getHomePage() {
      const { data, error } = await client.from("store_settings").select("features").eq("id", 1).maybeSingle();
      if (error) return rowToHomePage(null);
      return rowToHomePage(data?.features?.homePage);
    },

    async updateHomePage(page: HomePage) {
      const { data, error } = await client
        .from("store_settings")
        .update({ features: { ...(await savedFeatures()), homePage: page } })
        .eq("id", 1)
        .select("features")
        .single();
      if (error) throw friendly(error);
      return rowToHomePage(data.features?.homePage);
    },

    async createContactMessage(input: ContactInput) {
      const { data, error } = await client
        .from("contact_messages")
        .insert({
          name: input.name,
          email: input.email,
          phone: input.phone,
          order_code: input.orderCode,
          topic: input.topic,
          message: input.message,
        })
        .select("id, access_key")
        .single();
      if (error) throw friendly(error);
      return { id: data.id as string, accessKey: data.access_key as string };
    },

    async listContactMessages() {
      const { data, error } = await client
        .from("contact_messages")
        .select("*, contact_replies(*)")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw friendly(error);
      return (data ?? []).map(rowToContact);
    },

    async listContactMessagesByEmail(email: string) {
      const { data, error } = await client
        .from("contact_messages")
        .select("*, contact_replies(*)")
        .eq("email", email.trim().toLowerCase())
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw friendly(error);
      return (data ?? []).map(rowToContact);
    },

    async getContactMessage(id: string) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const { data, error } = await client
        .from("contact_messages")
        .select("*, contact_replies(*)")
        .eq("id", id)
        .maybeSingle();
      if (error) throw friendly(error);
      return data ? rowToContact(data) : null;
    },

    async addContactReply(id: string, author: "admin" | "customer", body: string) {
      const { data, error } = await client
        .from("contact_replies")
        .insert({ message_id: id, author, body })
        .select("*")
        .single();
      if (error) throw friendly(error);
      const { error: e2 } = await client
        .from("contact_messages")
        .update({ status: author === "admin" ? "replied" : "new" })
        .eq("id", id);
      if (e2) throw friendly(e2);
      return rowToContactReply(data);
    },

    async setContactStatus(id: string, status: "new" | "replied" | "resolved") {
      const { error } = await client.from("contact_messages").update({ status }).eq("id", id);
      if (error) throw friendly(error);
    },

    async deleteContactMessage(id: string) {
      const { error } = await client.from("contact_messages").delete().eq("id", id);
      if (error) throw friendly(error);
    },

    async createReview(input: NewReviewInput) {
      const { data, error } = await client
        .from("product_reviews")
        .insert({
          product_id: input.productId,
          order_id: input.orderId,
          order_item_id: input.orderItemId,
          user_id: input.userId,
          author_name: input.authorName,
          rating: input.rating,
          body: input.body,
          photo_path: input.photoPath,
          photo_url: input.photoUrl,
        })
        .select()
        .single();
      if (error) {
        if (error.code === "23505") throw new Error("You've already reviewed this sticker.");
        throw friendly(error);
      }
      return rowToReview(data);
    },

    async listReviews(status?: ReviewStatus) {
      let query = client.from("product_reviews").select("*").order("created_at", { ascending: false }).limit(500);
      if (status) query = query.eq("status", status);
      const { data, error } = await query;
      if (error) throw friendly(error);
      return (data ?? []).map(rowToReview);
    },

    async listOrderReviews(orderId: string) {
      const { data, error } = await client.from("product_reviews").select("*").eq("order_id", orderId);
      if (error) throw friendly(error);
      return (data ?? []).map(rowToReview);
    },

    async setReviewStatus(id: string, status: ReviewStatus) {
      const patch: Record<string, unknown> = { status, reviewed_at: new Date().toISOString() };
      if (status === "rejected") {
        // A rejected review's photo is removed for good.
        await removeReviewPhoto(id);
        patch.photo_path = null;
        patch.photo_url = null;
      }
      const { error } = await client.from("product_reviews").update(patch).eq("id", id);
      if (error) throw friendly(error);
    },

    async deleteReview(id: string) {
      await removeReviewPhoto(id);
      const { error } = await client.from("product_reviews").delete().eq("id", id);
      if (error) throw friendly(error);
    },

    async createCoupon(input: NewCouponInput) {
      const { data, error } = await client
        .from("coupons")
        .insert({
          code: input.code,
          percent: input.percent,
          source_order_id: input.sourceOrderId,
          email: input.email.toLowerCase(),
          phone: input.phone,
          expires_at: input.expiresAt,
          disabled: Boolean(input.disabled),
        })
        .select()
        .single();
      if (error) throw friendly(error);
      return rowToCoupon(data);
    },

    async getCouponForOrder(sourceOrderId: string) {
      const { data, error } = await client
        .from("coupons")
        .select("*")
        .eq("source_order_id", sourceOrderId)
        .maybeSingle();
      if (error) throw friendly(error);
      return data ? rowToCoupon(data) : null;
    },

    async listOpenCouponsFor(email: string) {
      const { data, error } = await client
        .from("coupons")
        .select("*")
        .eq("email", email.trim().toLowerCase())
        .is("used_order_id", null)
        .eq("disabled", false)
        .gt("expires_at", new Date().toISOString());
      if (error) throw friendly(error);
      return (data ?? []).map(rowToCoupon);
    },

    async listCoupons() {
      const { data, error } = await client
        .from("coupons")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw friendly(error);
      return (data ?? []).map(rowToCoupon);
    },

    async updateCoupon(id: string, patch: { percent?: number; disabled?: boolean }) {
      const { data, error } = await client
        .from("coupons")
        .update(patch)
        .eq("id", id)
        .is("used_order_id", null)
        .select("id");
      if (error) throw friendly(error);
      if (!data?.length) throw new Error("This offer was already used, so it can't be changed.");
    },

    async stats() {
      const { data, error } = await client.rpc("admin_stats");
      if (error) throw friendly(error);
      return data as AdminStats;
    },
  };
}
