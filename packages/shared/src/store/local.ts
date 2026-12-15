import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import seedData from "../seed-data.json";
import type {
  AdminStats,
  Category,
  CategoryInput,
  DataDriver,
  ListProductsOpts,
  NewOrderInput,
  Order,
  OrderStatus,
  Product,
  ProductInput,
} from "../types";
import { DEFAULT_STORE_SETTINGS, type StoreSettings } from "../shipping";
import { rowToFeatures, type FeatureFlags } from "../features";
import { puzzlePercentFrom } from "../thanks";
import { promosFrom, type Promo } from "../promos";
import { rowToHomePage, type HomePage } from "../home-page";
import { rowToWallCosts, type WallCosts } from "../wall-costs";
import { rowToTrendWalls, type TrendWalls } from "../trend-walls";
import { DEFAULT_HOME_RAILS, type HomeRail } from "../home-rails";
import { DEFAULT_FESTIVALS, type Festival } from "../festivals";
import { inCategory } from "../utils";
import type { ContactInput, ContactMessage, NewReviewInput, Review, ReviewStatus } from "../feedback";
import type { Coupon, NewCouponInput } from "../thanks";

type StoreShape = {
  categories: Category[];
  products: Product[];
  orders: Order[];
  settings?: StoreSettings;
  features?: FeatureFlags;
  homePage?: HomePage;
  puzzlePercent?: number;
  promos?: Promo[];
  wallCosts?: WallCosts;
  trendWalls?: TrendWalls;
  homeRails?: HomeRail[];
  festivals?: Festival[];
  contactMessages?: ContactMessage[];
  reviews?: Review[];
  coupons?: Coupon[];
};

const DAY_MS = 86_400_000;

function buildSeedStore(): StoreShape {
  const now = Date.now();
  const categories: Category[] = seedData.categories.map((c) => ({
    id: randomUUID(),
    name: c.name,
    slug: c.slug,
    sort: c.sort,
  }));
  const idBySlug = new Map(categories.map((c) => [c.slug, c.id]));
  const products: Product[] = seedData.products.map((p, i) => {
    // Stagger creation dates so "New Drops" ordering looks real.
    const created = new Date(now - i * 2 * DAY_MS).toISOString();
    return {
      id: randomUUID(),
      slug: p.slug,
      name: p.name,
      description: p.description,
      price: p.price,
      compareAtPrice: p.compareAtPrice,
      categoryId: idBySlug.get(p.category) ?? null,
      categoryIds: idBySlug.has(p.category) ? [idBySlug.get(p.category)!] : [],
      packItems: [],
      packSizes: [],
      imageUrl: p.image,
      tags: p.tags,
      featured: p.featured,
      isNew: false,
      isActive: p.isActive,
      stock: p.stock,
      sizes: [],
      aspectRatio: null,
      thumbUrl: null,
      tinyUrl: null,
      displayUrl: null,
      zoomUrl: null,
      createdAt: created,
      updatedAt: created,
    };
  });
  return { categories, products, orders: [] };
}

/**
 * File-backed demo driver used when Supabase env vars are not set.
 * Single-user/dev only: each mutation is a read-modify-write of one JSON file.
 */
export function createLocalDriver(filePath: string): DataDriver {
  const file = path.resolve(filePath);

  function persist(store: StoreShape): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, file);
  }

  function load(): StoreShape {
    if (!fs.existsSync(file)) {
      const store = buildSeedStore();
      persist(store);
      return store;
    }
    return JSON.parse(fs.readFileSync(file, "utf8")) as StoreShape;
  }

  const now = () => new Date().toISOString();

  /** Older saved messages have no replies / key yet. */
  function allContactMessages(): ContactMessage[] {
    return (load().contactMessages ?? []).map((m) => ({ ...m, replies: m.replies ?? [], accessKey: m.accessKey ?? "" }));
  }

  function assertSlugFree(store: StoreShape, slug: string, exceptId?: string) {
    if (store.products.some((p) => p.slug === slug && p.id !== exceptId)) {
      throw new Error(`A product with the slug "${slug}" already exists`);
    }
  }

  function getOrderOrThrow(store: StoreShape, id: string): Order {
    const order = store.orders.find((o) => o.id === id);
    if (!order) throw new Error("Order not found");
    return order;
  }

  function restock(store: StoreShape, order: Order) {
    for (const item of order.items) {
      if (!item.productId) continue;
      const product = store.products.find((p) => p.id === item.productId);
      if (product && product.stock !== null) {
        product.stock += item.quantity;
        product.updatedAt = now();
      }
    }
  }

  return {
    async listCategories() {
      return [...load().categories].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
    },

    async createCategory(input: CategoryInput) {
      const store = load();
      if (store.categories.some((c) => c.slug === input.slug)) {
        throw new Error(`A category with the slug "${input.slug}" already exists`);
      }
      const category: Category = { id: randomUUID(), ...input };
      store.categories.push(category);
      persist(store);
      return category;
    },

    async updateCategory(id, input) {
      const store = load();
      const category = store.categories.find((c) => c.id === id);
      if (!category) throw new Error("Category not found");
      if (input.slug && store.categories.some((c) => c.slug === input.slug && c.id !== id)) {
        throw new Error(`A category with the slug "${input.slug}" already exists`);
      }
      Object.assign(category, input);
      persist(store);
      return category;
    },

    async deleteCategory(id) {
      const store = load();
      store.categories = store.categories.filter((c) => c.id !== id);
      for (const p of store.products) {
        p.categoryIds = (p.categoryIds ?? []).filter((c) => c !== id);
        p.categoryId = p.categoryIds[0] ?? null;
      }
      persist(store);
    },

    async listProducts(opts: ListProductsOpts = {}) {
      const store = load();
      let products = [...store.products];
      if (opts.activeOnly) products = products.filter((p) => p.isActive);
      if (opts.categorySlug) {
        const cat = store.categories.find((c) => c.slug === opts.categorySlug);
        if (!cat) return [];
        products = products.filter((p) => inCategory(p, cat.id));
      }
      if (opts.q) {
        const q = opts.q.toLowerCase();
        products = products.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.tags.some((t) => t.toLowerCase().includes(q))
        );
      }
      return products.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async getProductBySlug(slug) {
      return load().products.find((p) => p.slug === slug) ?? null;
    },

    async getProductById(id) {
      return load().products.find((p) => p.id === id) ?? null;
    },

    async getProductsByIds(ids) {
      const set = new Set(ids);
      return load().products.filter((p) => set.has(p.id));
    },

    async createProduct(input: ProductInput) {
      const store = load();
      assertSlugFree(store, input.slug);
      const ts = now();
      const product: Product = {
        id: randomUUID(),
        ...input,
        categoryId: input.categoryIds[0] ?? null,
        thumbUrl: input.thumbUrl ?? null,
        tinyUrl: input.tinyUrl ?? null,
        displayUrl: input.displayUrl ?? null,
        zoomUrl: input.zoomUrl ?? null,
        packItems: input.packItems ?? [],
        packSizes: input.packSizes ?? [],
        createdAt: ts,
        updatedAt: ts,
      };
      store.products.unshift(product);
      persist(store);
      return product;
    },

    async updateProduct(id, input) {
      const store = load();
      const product = store.products.find((p) => p.id === id);
      if (!product) throw new Error("Product not found");
      if (input.slug) assertSlugFree(store, input.slug, id);
      Object.assign(product, input, { updatedAt: now() });
      if (input.categoryIds) product.categoryId = input.categoryIds[0] ?? null;
      persist(store);
      return product;
    },

    async deleteProduct(id) {
      const store = load();
      store.products = store.products.filter((p) => p.id !== id);
      for (const order of store.orders) {
        for (const item of order.items) {
          if (item.productId === id) item.productId = null;
        }
      }
      persist(store);
    },

    async createOrder(input: NewOrderInput) {
      const store = load();
      const id = randomUUID();
      const ts = now();
      const order: Order = {
        id,
        status: "pending",
        customerName: input.customer.name,
        email: input.customer.email,
        phone: input.customer.phone,
        address1: input.customer.address1,
        address2: input.customer.address2,
        city: input.customer.city,
        state: input.customer.state,
        pincode: input.customer.pincode,
        subtotal: input.subtotal,
        shippingFee: input.shippingFee,
        gstAmount: input.gstAmount,
        gstRate: input.gstRate,
        discountAmount: input.discountAmount,
        discountCode: input.discountCode,
        total: input.total,
        feedbackToken: randomUUID().replace(/-/g, ""),
        printToken: null,
        paymentProvider: input.paymentProvider,
        cfOrderId: null,
        cfPaymentId: null,
        paymentNote: null,
        createdAt: ts,
        updatedAt: ts,
        paidAt: null,
        userId: input.userId,
        packedAt: null,
        shippedAt: null,
        deliveredAt: null,
        courier: null,
        trackingNumber: null,
        trackingUrl: null,
        invoiceNumber: null,
        invoiceDate: null,
        shiprocketOrderId: null,
        shiprocketShipmentId: null,
        labelUrl: null,
        courierStatus: null,
        courierStatusAt: null,
        items: input.items.map((item) => ({
          id: randomUUID(),
          orderId: id,
          productId: item.productId,
          name: item.name,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          imageUrl: item.imageUrl,
          sizeInches: item.sizeInches,
          sizeLabel: item.sizeLabel,
          isCustom: Boolean(item.isCustom),
          customFile: null,
          customRef: item.customRef ?? null,
          customSpec: item.customSpec ?? null,
          finishedFiles: [],
          packPosters: item.packPosters ?? null,
        })),
      };
      store.orders.unshift(order);
      persist(store);
      return order;
    },

    async getOrder(id) {
      return load().orders.find((o) => o.id === id) ?? null;
    },

    async getOrderByPrintToken(token) {
      if (!token) return null;
      return load().orders.find((o) => o.printToken === token) ?? null;
    },

    async setPrintToken(id, token) {
      const store = load();
      const order = store.orders.find((o) => o.id === id);
      if (!order) throw new Error("Order not found");
      order.printToken = token;
      persist(store);
    },

    async listOrders(opts = {}) {
      let orders = [...load().orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      if (opts.status) orders = orders.filter((o) => o.status === opts.status);
      if (opts.limit) orders = orders.slice(0, opts.limit);
      return orders;
    },

    async markOrderPaid(id, info = {}) {
      const store = load();
      const order = getOrderOrThrow(store, id);
      if (order.status !== "pending" && order.status !== "failed") return order;
      order.status = "paid";
      order.paidAt = now();
      order.updatedAt = order.paidAt;
      if (info.paymentId) order.cfPaymentId = info.paymentId;
      if (info.note) order.paymentNote = info.note;
      const coupon = order.discountCode
        ? store.coupons?.find((c) => c.code === order.discountCode && !c.usedOrderId)
        : null;
      if (coupon) Object.assign(coupon, { usedOrderId: order.id, usedAt: order.paidAt });
      for (const item of order.items) {
        if (!item.productId) continue;
        const product = store.products.find((p) => p.id === item.productId);
        if (product && product.stock !== null) {
          product.stock = Math.max(0, product.stock - item.quantity);
          product.updatedAt = order.updatedAt;
        }
      }
      persist(store);
      return order;
    },

    async markOrderFailed(id, note) {
      const store = load();
      const order = getOrderOrThrow(store, id);
      if (order.status !== "pending") return order;
      order.status = "failed";
      order.updatedAt = now();
      if (note) order.paymentNote = note;
      persist(store);
      return order;
    },

    // Demo orders have no stored own posters.
    async clearOwnPosters() {},

    async updateOrderStatus(id, status, shipment) {
      const allowedFrom: Record<string, OrderStatus> = {
        packed: "paid",
        shipped: "packed",
        delivered: "shipped",
      };
      const store = load();
      const order = getOrderOrThrow(store, id);
      if (order.status !== allowedFrom[status]) {
        throw new Error(`Cannot mark a "${order.status}" order as "${status}"`);
      }
      const ts = now();
      order.status = status;
      order.updatedAt = ts;
      if (status === "packed") order.packedAt = ts;
      if (status === "delivered") order.deliveredAt = ts;
      if (status === "shipped") {
        order.shippedAt = ts;
        if (shipment) {
          order.courier = shipment.courier;
          order.trackingNumber = shipment.trackingNumber;
          order.trackingUrl = shipment.trackingUrl;
        }
      }
      persist(store);
      return order;
    },

    async cancelOrder(id) {
      const store = load();
      const order = getOrderOrThrow(store, id);
      if (!["pending", "paid", "packed"].includes(order.status)) {
        throw new Error(`Cannot cancel a "${order.status}" order`);
      }
      if (order.status === "paid" || order.status === "packed") {
        restock(store, order);
      }
      order.status = "cancelled";
      order.updatedAt = now();
      persist(store);
      return order;
    },

    // Carts are only saved to Supabase; the demo store has none.
    async linkCartToOrder() {},

    async setCfOrderId(id, cfOrderId) {
      const store = load();
      const order = getOrderOrThrow(store, id);
      order.cfOrderId = cfOrderId;
      order.updatedAt = now();
      persist(store);
    },

    async setPaymentNote(id, note, paymentId) {
      const store = load();
      const order = getOrderOrThrow(store, id);
      order.paymentNote = note;
      if (paymentId) order.cfPaymentId = paymentId;
      order.updatedAt = now();
      persist(store);
    },

    async claimGuestOrders() {
      return 0;
    },

    async listOrdersByCode(code) {
      return load().orders
        .filter((o) => o.discountCode === code || (o.discountCode ?? "").startsWith(`${code}:`))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 1000);
    },

    async discountCodeTaken(code) {
      return load().orders.some((o) => o.discountCode === code && ["paid", "packed", "shipped", "delivered"].includes(o.status));
    },

    async discountCodeUsed(code, by) {
      const email = by.email.trim().toLowerCase();
      const phone = by.phone.replace(/\D/g, "").slice(-10);
      return load().orders.some(
        (o) =>
          o.discountCode === code &&
          ["paid", "packed", "shipped", "delivered"].includes(o.status) &&
          ((email && o.email.toLowerCase() === email) || (phone && o.phone.replace(/\D/g, "").endsWith(phone)))
      );
    },

    async listPendingOrdersForUser(userId, sinceIso) {
      return load()
        .orders.filter(
          (o) =>
            o.userId === userId &&
            o.status === "pending" &&
            o.paymentProvider !== "simulator" &&
            o.createdAt >= sinceIso
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 5);
    },

    async setShipmentRefs(id, refs) {
      const store = load();
      const order = getOrderOrThrow(store, id);
      if (refs.shiprocketOrderId !== undefined) order.shiprocketOrderId = refs.shiprocketOrderId;
      if (refs.shiprocketShipmentId !== undefined) order.shiprocketShipmentId = refs.shiprocketShipmentId;
      if (refs.labelUrl !== undefined) order.labelUrl = refs.labelUrl;
      if (refs.courier !== undefined) order.courier = refs.courier;
      if (refs.trackingNumber !== undefined) order.trackingNumber = refs.trackingNumber;
      if (refs.trackingUrl !== undefined) order.trackingUrl = refs.trackingUrl;
      persist(store);
    },

    async setCourierStatus(id, status) {
      const store = load();
      const order = getOrderOrThrow(store, id);
      order.courierStatus = status;
      order.courierStatusAt = now();
      persist(store);
    },

    async findOrderForShipment(ref) {
      const orders = load().orders;
      return (
        (ref.orderId && orders.find((o) => o.id === ref.orderId)) ||
        (ref.shiprocketOrderId && orders.find((o) => o.shiprocketOrderId === ref.shiprocketOrderId)) ||
        (ref.awb && orders.find((o) => o.trackingNumber === ref.awb)) ||
        null
      );
    },

    async getSettings() {
      return load().settings ?? DEFAULT_STORE_SETTINGS;
    },

    async updateSettings(settings: StoreSettings) {
      const store = load();
      store.settings = settings;
      persist(store);
      return settings;
    },

    async getHomeRails() {
      return load().homeRails ?? DEFAULT_HOME_RAILS;
    },

    async updateHomeRails(rails: HomeRail[]) {
      const store = load();
      store.homeRails = rails;
      persist(store);
      return rails;
    },

    async getFestivals() {
      return load().festivals ?? DEFAULT_FESTIVALS;
    },

    async updateFestivals(festivals: Festival[]) {
      const store = load();
      store.festivals = festivals;
      persist(store);
      return festivals;
    },

    async replaceCustomFile(orderId: string, itemId: string, path: string, url: string) {
      const store = load();
      const item = store.orders.find((o) => o.id === orderId)?.items.find((i) => i.id === itemId);
      if (!item?.isCustom) throw new Error("Not a custom sticker");
      item.customFile = path;
      item.imageUrl = url;
      persist(store);
    },

    async setFinishedFiles(orderId: string, itemId: string, urls: string[]) {
      const store = load();
      const item = store.orders.find((o) => o.id === orderId)?.items.find((i) => i.id === itemId);
      if (!item?.isCustom) throw new Error("Not a custom sticker");
      item.finishedFiles = urls;
      persist(store);
    },

    async getFeatures() {
      return rowToFeatures(load().features);
    },

    async updateFeatures(flags: FeatureFlags) {
      const store = load();
      store.features = flags;
      persist(store);
      return flags;
    },

    async getWallCosts() {
      return rowToWallCosts(load().wallCosts);
    },

    async updateWallCosts(costs: WallCosts) {
      const store = load();
      store.wallCosts = costs;
      persist(store);
      return rowToWallCosts(costs);
    },

    async getTrendWalls() {
      return rowToTrendWalls(load().trendWalls);
    },

    async updateTrendWallsPrompt(prompt: string) {
      const store = load();
      store.trendWalls = { ...rowToTrendWalls(store.trendWalls), prompt };
      persist(store);
      return rowToTrendWalls(store.trendWalls);
    },

    async getPuzzlePercent() {
      return puzzlePercentFrom(load());
    },

    async updatePuzzlePercent(percent: number) {
      const store = load();
      store.puzzlePercent = percent;
      persist(store);
      return puzzlePercentFrom(store);
    },

    async getPromos() {
      return promosFrom(load());
    },

    async updatePromos(promos: Promo[]) {
      const store = load();
      store.promos = promos;
      persist(store);
      return promosFrom(store);
    },

    async getHomePage() {
      return rowToHomePage(load().homePage);
    },

    async updateHomePage(page: HomePage) {
      const store = load();
      store.homePage = page;
      persist(store);
      return rowToHomePage(page);
    },

    async createContactMessage(input: ContactInput) {
      const store = load();
      const m: ContactMessage = {
        ...input,
        id: randomUUID(),
        status: "new",
        createdAt: now(),
        accessKey: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""),
        replies: [],
      };
      store.contactMessages = [m, ...(store.contactMessages ?? [])];
      persist(store);
      return { id: m.id, accessKey: m.accessKey };
    },

    async listContactMessages() {
      return allContactMessages();
    },

    async listContactMessagesByEmail(email) {
      const want = email.trim().toLowerCase();
      return allContactMessages().filter((m) => m.email.toLowerCase() === want);
    },

    async getContactMessage(id) {
      return allContactMessages().find((m) => m.id === id) ?? null;
    },

    async addContactReply(id, author, body) {
      const store = load();
      const m = store.contactMessages?.find((x) => x.id === id);
      if (!m) throw new Error("Message not found");
      const reply = { id: randomUUID(), messageId: id, author, body, createdAt: now() };
      m.replies = [...(m.replies ?? []), reply];
      m.status = author === "admin" ? "replied" : "new";
      persist(store);
      return reply;
    },

    async setContactStatus(id, status) {
      const store = load();
      const m = store.contactMessages?.find((x) => x.id === id);
      if (m) m.status = status;
      persist(store);
    },

    async deleteContactMessage(id) {
      const store = load();
      store.contactMessages = (store.contactMessages ?? []).filter((x) => x.id !== id);
      persist(store);
    },

    async createReview(input: NewReviewInput) {
      const store = load();
      if ((store.reviews ?? []).some((r) => r.orderItemId === input.orderItemId)) {
        throw new Error("You've already reviewed this sticker.");
      }
      const review: Review = { ...input, id: randomUUID(), status: "pending", createdAt: now(), reviewedAt: null };
      store.reviews = [review, ...(store.reviews ?? [])];
      persist(store);
      return review;
    },

    async listReviews(status?: ReviewStatus) {
      const all = load().reviews ?? [];
      return status ? all.filter((r) => r.status === status) : all;
    },

    async listOrderReviews(orderId) {
      return (load().reviews ?? []).filter((r) => r.orderId === orderId);
    },

    async setReviewStatus(id, status) {
      const store = load();
      const r = store.reviews?.find((x) => x.id === id);
      if (r) Object.assign(r, { status, reviewedAt: now() });
      persist(store);
    },

    async deleteReview(id) {
      const store = load();
      store.reviews = (store.reviews ?? []).filter((x) => x.id !== id);
      persist(store);
    },

    async createCoupon(input: NewCouponInput) {
      const store = load();
      if ((store.coupons ?? []).some((c) => c.sourceOrderId === input.sourceOrderId || c.code === input.code)) {
        throw new Error("A code already exists for this order.");
      }
      const coupon: Coupon = {
        ...input,
        email: input.email.toLowerCase(),
        id: randomUUID(),
        usedOrderId: null,
        usedAt: null,
        disabled: Boolean(input.disabled),
        createdAt: now(),
      };
      store.coupons = [coupon, ...(store.coupons ?? [])];
      persist(store);
      return coupon;
    },

    async getCouponForOrder(sourceOrderId) {
      return (load().coupons ?? []).find((c) => c.sourceOrderId === sourceOrderId) ?? null;
    },

    async listOpenCouponsFor(email) {
      const at = now();
      const mail = email.trim().toLowerCase();
      return (load().coupons ?? []).filter((c) => c.email === mail && !c.usedOrderId && !c.disabled && c.expiresAt > at);
    },

    async listCoupons() {
      return load().coupons ?? [];
    },

    async updateCoupon(id, patch) {
      const store = load();
      const c = store.coupons?.find((x) => x.id === id);
      if (!c || c.usedOrderId) throw new Error("This offer was already used, so it can't be changed.");
      Object.assign(c, patch);
      persist(store);
    },

    async stats() {
      const store = load();
      const ordersByStatus: Partial<Record<OrderStatus, number>> = {};
      let revenue = 0;
      let itemsSold = 0;
      const paidLike: OrderStatus[] = ["paid", "packed", "shipped", "delivered"];
      for (const order of store.orders) {
        ordersByStatus[order.status] = (ordersByStatus[order.status] ?? 0) + 1;
        if (paidLike.includes(order.status)) {
          revenue += order.total;
          itemsSold += order.items.reduce((sum, item) => sum + item.quantity, 0);
        }
      }
      const stats: AdminStats = {
        products: store.products.length,
        activeProducts: store.products.filter((p) => p.isActive).length,
        outOfStock: store.products.filter((p) => p.stock === 0).length,
        lowStock: store.products.filter((p) => p.stock !== null && p.stock > 0 && p.stock <= 3)
          .length,
        totalOrders: store.orders.length,
        ordersByStatus,
        revenue,
        itemsSold,
      };
      return stats;
    },

    async resetDemoData() {
      persist(buildSeedStore());
    },
  };
}
