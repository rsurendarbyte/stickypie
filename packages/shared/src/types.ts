import type { CustomSpec } from "./custom";
export type Category = {
  id: string;
  name: string;
  slug: string;
  sort: number;
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  description: string;
  /** Price in whole INR (₹). */
  price: number;
  /** Strike-through price in whole INR, for sales. */
  compareAtPrice: number | null;
  /** Main category (= categoryIds[0]) — breadcrumbs, "more like this". */
  categoryId: string | null;
  /** Every category the sticker is in, main first. */
  categoryIds: string[];
  imageUrl: string;
  /** Small WebP for cards (made by the admin); null → use imageUrl. */
  thumbUrl: string | null;
  /** 240px WebP for very small spots; null until built (use thumbUrl). */
  tinyUrl: string | null;
  /** Mid-size WebP for the hero and product page (made by the admin); null → use imageUrl. */
  displayUrl: string | null;
  /** Watermarked WebP for the zoom views; null → use displayUrl. */
  zoomUrl: string | null;
  tags: string[];
  featured: boolean;
  /** Shows the "NEW" badge on the storefront (set by hand in the admin). */
  isNew: boolean;
  /** "Open for sale" — hidden from the storefront when false. */
  isActive: boolean;
  /** null = inventory not tracked (never sells out). */
  stock: number | null;
  /**
   * Sizes on sale, each with its own price. Empty = one size at `price`.
   * When set, `price`/`compareAtPrice` mirror the cheapest size ("from ₹X").
   */
  sizes: ProductSize[];
  /** Artwork width / height — turns "6 inch" into real dimensions. */
  aspectRatio: number | null;
  /** Poster packs: the posters in the pack (product ids, wall order). Empty = a normal sticker. */
  packItems: string[];
  /** Poster packs: each poster's size (longest side, inches), same order as packItems. Missing → 6 (4 × 6 in). */
  packSizes: number[];
  createdAt: string;
  updatedAt: string;
};

/** A sticker size: `inches` is the longest side. Prices in whole INR. */
export type ProductSize = {
  inches: number;
  price: number;
  compareAtPrice: number | null;
};

export type OrderStatus =
  | "pending"
  | "paid"
  | "failed"
  | "packed"
  | "shipped"
  | "delivered"
  | "cancelled";

export type PaymentProvider = "cashfree" | "razorpay" | "simulator";

export type OrderItem = {
  id: string;
  orderId: string;
  productId: string | null;
  name: string;
  unitPrice: number;
  quantity: number;
  imageUrl: string;
  /** Chosen size (longest side, inches); null for single-size products. */
  sizeInches: number | null;
  /** e.g. `6″ — 6 × 3.1 in`, frozen at order time for printing. */
  sizeLabel: string | null;
  /** A custom sticker (shopper's own artwork) rather than a catalogue sticker. */
  isCustom: boolean;
  /** Custom stickers: the uploaded artwork's storage path; null until uploaded. */
  customFile: string | null;
  /** Custom stickers: links to artwork the shopper picked before paying. */
  customRef: string | null;
  /** QR / name stickers: what to draw (the admin makes the print file from it). Avatar books: pages + styles. */
  customSpec: CustomSpec | null;
  /** Avatar packs: the finished stickers we drew, shown to the shopper on the order page. */
  finishedFiles: string[];
  /** Poster packs: the posters bought, frozen at order time (wall order); null for anything else. */
  packPosters: PackPoster[] | null;
};

/** One poster of an ordered poster pack. */
export type PackPoster = {
  name: string;
  imageUrl: string;
  /** Longest side, inches (2:3: 6 = 4 × 6 in, 9 = 6 × 9 in). */
  inches: number;
  /** A picture the shopper added themselves, not one of ours. */
  own?: boolean;
  /** Our poster's product id (orders from 2026-12 on): the admin finds its print file by it. */
  productId?: string;
};

export type CustomerInfo = {
  name: string;
  email: string;
  phone: string;
  address1: string;
  address2: string | null;
  city: string;
  state: string;
  pincode: string;
};

export type Order = {
  id: string;
  status: OrderStatus;
  customerName: string;
  email: string;
  phone: string;
  address1: string;
  address2: string | null;
  city: string;
  state: string;
  pincode: string;
  subtotal: number;
  shippingFee: number;
  /** GST added on top (whole ₹). null = older order whose prices included GST. */
  gstAmount: number | null;
  gstRate: number | null;
  /** ₹ off the sticker subtotal from a next-order code (0 = none). */
  discountAmount: number;
  discountCode: string | null;
  /** subtotal − discountAmount + shippingFee + gstAmount. */
  total: number;
  /** Random key in the thank-you card's QR: opens feedback without signing in. */
  feedbackToken: string | null;
  /** Random key of the printer's job link (/print-job/<key>); null = no job made. Works only while the order is paid (not yet packed). */
  printToken: string | null;
  paymentProvider: PaymentProvider;
  cfOrderId: string | null;
  cfPaymentId: string | null;
  paymentNote: string | null;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  /** The shopper account that placed it (null for demo-mode/legacy orders). */
  userId: string | null;
  packedAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  courier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  /** Assigned when the order is marked delivered (GST invoice). */
  invoiceNumber: string | null;
  invoiceDate: string | null;
  /** Shiprocket references (set when shipped through Shiprocket). */
  shiprocketOrderId: string | null;
  shiprocketShipmentId: string | null;
  labelUrl: string | null;
  /** Courier's latest status from tracking updates, e.g. "OUT FOR DELIVERY". */
  courierStatus: string | null;
  courierStatusAt: string | null;
  items: OrderItem[];
};

export type ShipmentInfo = {
  courier: string;
  trackingNumber: string;
  trackingUrl: string | null;
};

export type ProductInput = {
  name: string;
  slug: string;
  description: string;
  price: number;
  compareAtPrice: number | null;
  /** Categories, main first (can be empty). */
  categoryIds: string[];
  imageUrl: string;
  tags: string[];
  featured: boolean;
  isNew: boolean;
  isActive: boolean;
  stock: number | null;
  sizes: ProductSize[];
  aspectRatio: number | null;
  packItems?: string[];
  packSizes?: number[];
  thumbUrl?: string | null;
  tinyUrl?: string | null;
  displayUrl?: string | null;
  zoomUrl?: string | null;
  /** Admin only: the public address a master was copied from (kept to delete it later). */
  masterSourceUrl?: string | null;
};

export type CategoryInput = {
  name: string;
  slug: string;
  sort: number;
};

export type NewOrderInput = {
  customer: CustomerInfo;
  items: Array<{
    /** null for custom stickers. */
    productId: string | null;
    name: string;
    unitPrice: number;
    quantity: number;
    imageUrl: string;
    sizeInches: number | null;
    sizeLabel: string | null;
    isCustom?: boolean;
    customRef?: string | null;
    customSpec?: CustomSpec | null;
    packPosters?: PackPoster[] | null;
  }>;
  subtotal: number;
  shippingFee: number;
  gstAmount: number;
  gstRate: number;
  discountAmount: number;
  discountCode: string | null;
  total: number;
  paymentProvider: PaymentProvider;
  userId: string | null;
};

export type AdminStats = {
  products: number;
  activeProducts: number;
  outOfStock: number;
  lowStock: number;
  totalOrders: number;
  ordersByStatus: Partial<Record<OrderStatus, number>>;
  /** Sum of totals for orders that were successfully paid (paid/packed/shipped/delivered). */
  revenue: number;
  itemsSold: number;
};

export type ListProductsOpts = {
  activeOnly?: boolean;
  categorySlug?: string;
  q?: string;
};

import type { StoreSettings } from "./shipping";
import type { FeatureFlags } from "./features";
import type { HomeRail } from "./home-rails";
import type { HomePage } from "./home-page";
import type { WallCosts } from "./wall-costs";
import type { TrendWalls } from "./trend-walls";
import type { Festival } from "./festivals";
import type { ContactInput, ContactMessage, ContactReply, ContactStatus, NewReviewInput, Review, ReviewStatus } from "./feedback";
import type { Coupon, NewCouponInput } from "./thanks";
import type { Promo } from "./promos";

export interface DataDriver {
  listCategories(): Promise<Category[]>;
  createCategory(input: CategoryInput): Promise<Category>;
  updateCategory(id: string, input: Partial<CategoryInput>): Promise<Category>;
  deleteCategory(id: string): Promise<void>;

  listProducts(opts?: ListProductsOpts): Promise<Product[]>;
  getProductBySlug(slug: string): Promise<Product | null>;
  getProductById(id: string): Promise<Product | null>;
  getProductsByIds(ids: string[]): Promise<Product[]>;
  createProduct(input: ProductInput): Promise<Product>;
  updateProduct(id: string, input: Partial<ProductInput>): Promise<Product>;
  deleteProduct(id: string): Promise<void>;

  createOrder(input: NewOrderInput): Promise<Order>;
  getOrder(id: string): Promise<Order | null>;
  /** The order whose print job link has this key (null if none). */
  getOrderByPrintToken(token: string): Promise<Order | null>;
  /** Admin: make (random key) or switch off (null) the order's print job link. */
  setPrintToken(id: string, token: string | null): Promise<void>;
  listOrders(opts?: { status?: OrderStatus; limit?: number }): Promise<Order[]>;
  /** Idempotent: transitions pending/failed → paid and decrements tracked stock once. */
  markOrderPaid(
    id: string,
    info?: { paymentId?: string | null; note?: string | null }
  ): Promise<Order>;
  markOrderFailed(id: string, note?: string | null): Promise<Order>;
  /** Fulfillment transitions only: paid→packed→shipped→delivered. */
  /** Courier details are saved when marking an order shipped. */
  /** Deletes the pictures of an order's own posters; the order keeps their names and sizes. */
  clearOwnPosters(id: string): Promise<void>;
  updateOrderStatus(
    id: string,
    status: "packed" | "shipped" | "delivered",
    shipment?: ShipmentInfo
  ): Promise<Order>;
  /** Allowed from pending/paid/packed; restocks items if payment had been captured. */
  cancelOrder(id: string): Promise<Order>;
  setCfOrderId(id: string, cfOrderId: string): Promise<void>;
  /** Links a shopper's pending cart to the order made from it; paying that order marks the cart ordered. */
  linkCartToOrder(token: string, orderId: string, userId: string | null): Promise<void>;
  /** Records payment details without changing the status (e.g. paid after cancellation). */
  setPaymentNote(id: string, note: string, paymentId?: string | null): Promise<void>;
  /** A shopper's unpaid online-payment orders created since `sinceIso`, newest first. */
  listPendingOrdersForUser(userId: string, sinceIso: string): Promise<Order[]>;
  /** True when a paid (or later) order with this phone or email used this discount code. */
  discountCodeUsed(code: string, by: { email: string; phone: string }): Promise<boolean>;
  /** True when any paid (or later) order used this discount code, whoever placed it. */
  discountCodeTaken(code: string): Promise<boolean>;
  /** Every order whose discount code is `code` or starts with `code:` (a promotion's free claims), newest first, at most 1000. */
  listOrdersByCode(code: string): Promise<Order[]>;
  /** Guest orders placed with this (confirmed) email move onto the account. Returns how many. */
  claimGuestOrders(email: string, userId: string): Promise<number>;
  /** Shiprocket: remember the shipment / label on the order. */
  setShipmentRefs(
    id: string,
    refs: {
      shiprocketOrderId?: string | null;
      shiprocketShipmentId?: string | null;
      labelUrl?: string | null;
      /** Courier + AWB booked ahead of pickup (status stays "packed"). */
      courier?: string | null;
      trackingNumber?: string | null;
      trackingUrl?: string | null;
    }
  ): Promise<void>;
  /** Latest courier status from tracking updates. */
  setCourierStatus(id: string, status: string): Promise<void>;
  /** Finds the order a courier tracking update is about. */
  findOrderForShipment(ref: { orderId?: string | null; shiprocketOrderId?: string | null; awb?: string | null }): Promise<Order | null>;

  /** Minimum order + shipping zones (one row, edited in the admin). */
  getSettings(): Promise<StoreSettings>;
  updateSettings(settings: StoreSettings): Promise<StoreSettings>;
  /** Home page layout (DEFAULT_HOME_RAILS until edited). */
  getHomeRails(): Promise<HomeRail[]>;
  updateHomeRails(rails: HomeRail[]): Promise<HomeRail[]>;
  /** The hero and the page's sections (DEFAULT_HOME_PAGE until edited). */
  getHomePage(): Promise<HomePage>;
  /** The poster puzzle prize's percent off (admin → Features). */
  getPuzzlePercent(): Promise<number>;
  updatePuzzlePercent(percent: number): Promise<number>;
  /** Partner promotions: a free puzzle poster of the partner's poster (admin → Features). */
  getPromos(): Promise<Promo[]>;
  updatePromos(promos: Promo[]): Promise<Promo[]>;
  updateHomePage(page: HomePage): Promise<HomePage>;
  getWallCosts(): Promise<WallCosts>;
  updateWallCosts(costs: WallCosts): Promise<WallCosts>;
  getTrendWalls(): Promise<TrendWalls>;
  /** Saves the daily run's instructions; its last run is kept. */
  updateTrendWallsPrompt(prompt: string): Promise<TrendWalls>;
  /** Festivals & special days (DEFAULT_FESTIVALS until edited). */
  getFestivals(): Promise<Festival[]>;
  updateFestivals(festivals: Festival[]): Promise<Festival[]>;
  /** Storefront feature switches (admin → Features). */
  getFeatures(): Promise<FeatureFlags>;
  /** Shopper uploaded (or replaced) a custom sticker's artwork after paying. */
  replaceCustomFile(orderId: string, itemId: string, path: string, url: string): Promise<void>;
  /** Admin: the finished pages made for an avatar sticker book (replaces the list). */
  setFinishedFiles(orderId: string, itemId: string, urls: string[]): Promise<void>;
  updateFeatures(flags: FeatureFlags): Promise<FeatureFlags>;

  /** Contact form (written by the storefront server, read in the admin). */
  createContactMessage(input: ContactInput): Promise<{ id: string; accessKey: string }>;
  /** Newest first, each with its replies. */
  listContactMessages(): Promise<ContactMessage[]>;
  /** Signed-in shopper's "My messages": conversations started with this email. */
  listContactMessagesByEmail(email: string): Promise<ContactMessage[]>;
  getContactMessage(id: string): Promise<ContactMessage | null>;
  /** Adds a reply; admin → status replied, customer → status new (reopens). */
  addContactReply(id: string, author: ContactReply["author"], body: string): Promise<ContactReply>;
  setContactStatus(id: string, status: ContactStatus): Promise<void>;
  deleteContactMessage(id: string): Promise<void>;

  /** Reviews: created after delivery, shown once approved. */
  createReview(input: NewReviewInput): Promise<Review>;
  listReviews(status?: ReviewStatus): Promise<Review[]>;
  listOrderReviews(orderId: string): Promise<Review[]>;
  setReviewStatus(id: string, status: ReviewStatus): Promise<void>;
  deleteReview(id: string): Promise<void>;

  /** Next-order offers the admin approved from thank-you card feedback. */
  createCoupon(input: NewCouponInput): Promise<Coupon>;
  getCouponForOrder(sourceOrderId: string): Promise<Coupon | null>;
  /** Approved, unused, unexpired offers for this customer's (verified account) email. */
  listOpenCouponsFor(email: string): Promise<Coupon[]>;
  listCoupons(): Promise<Coupon[]>;
  /** Admin edits an offer (until it's used): its % and/or on/off. */
  updateCoupon(id: string, patch: { percent?: number; disabled?: boolean }): Promise<void>;

  stats(): Promise<AdminStats>;
  /** Local demo driver only. */
  resetDemoData?(): Promise<void>;
}
