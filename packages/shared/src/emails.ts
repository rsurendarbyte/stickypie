// Branded transactional emails. Used by the storefront (welcome email, sent
// through Resend) and by scripts/configure-auth.mjs (Supabase's reset-password
// email). Deliberately import-free so Node can load this file directly.

export type EmailContent = { subject: string; html: string; text: string };

/** colors: the shop theme (SHOP_THEME in theme.ts), passed in so this file stays import-free. */
type EmailBrand = { siteUrl: string; supportEmail: string; colors: { brand: string; brand2: string } };

// Images in emails always load from the live site: inboxes can't reach
// localhost or a preview address.
const EMAIL_ASSETS = "https://stickypie.in";

const INK = "#15161e";
const MUTED = "#64708a";
const PAGE = "#f6f7f9";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function layout(opts: {
  brand: EmailBrand;
  preheader: string;
  heading: string;
  paragraphs: string[];
  /** Optional button (a code email has none). */
  cta?: { label: string; url: string };
  afterCta?: string;
  footnote: string;
}): string {
  const { brand } = opts;
  const host = brand.siteUrl.replace(/^https?:\/\//, "");
  const paragraphs = opts.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${MUTED}">${p}</p>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(opts.heading)}</title></head>
<body style="margin:0;padding:0;background:${PAGE}">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAGE}">
<tr><td align="center" style="padding:32px 16px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif">
    <tr><td style="padding:0 4px 18px">
      <a href="${brand.siteUrl}" style="text-decoration:none;font-size:24px;font-weight:800;color:${INK};letter-spacing:-0.5px">
        <img src="${EMAIL_ASSETS}/icons/icon-192.png" width="36" height="36" alt="StickyPie" style="display:inline-block;width:36px;height:36px;border:0;border-radius:10px;vertical-align:middle;margin-right:8px"><span style="vertical-align:middle">Sticky<span style="color:#f9530a">Pie</span></span>
      </a>
    </td></tr>
    <tr><td style="background:#ffffff;border:1px solid #e4e7ee;border-radius:18px;overflow:hidden">
      <div style="height:6px;background:${brand.colors.brand};background-image:linear-gradient(90deg,${brand.colors.brand},${brand.colors.brand2})"></div>
      <div style="padding:30px 28px 26px">
        <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:${INK}">${opts.heading}</h1>
        ${paragraphs}
        ${
          opts.cta
            ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 6px"><tr><td style="border-radius:12px;background:${brand.colors.brand};background-image:linear-gradient(90deg,${brand.colors.brand},${brand.colors.brand2})">
          <a href="${opts.cta.url}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none">${escapeHtml(opts.cta.label)}</a>
        </td></tr></table>`
            : ""
        }
        ${opts.afterCta ? `<p style="margin:14px 0 0;font-size:13px;line-height:1.6;color:${MUTED}">${opts.afterCta}</p>` : ""}
      </div>
      <div style="padding:16px 28px;border-top:1px solid #edeff4;background:#fbfcfd">
        <p style="margin:0;font-size:12px;line-height:1.6;color:${MUTED}">${opts.footnote}</p>
      </div>
    </td></tr>
    <tr><td style="padding:18px 4px 0;text-align:center;font-size:12px;line-height:1.7;color:${MUTED}">
      Premium die-cut vinyl stickers · <a href="${brand.siteUrl}" style="color:${MUTED}">${host}</a><br>
      Questions? <a href="mailto:${brand.supportEmail}" style="color:${brand.colors.brand};text-decoration:none">${brand.supportEmail}</a>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

/** The 6-digit code a new shopper types in to confirm their email. */
export function verificationCodeEmail(brand: EmailBrand, code: string): EmailContent {
  return {
    subject: `${code} is your StickyPie verification code`,
    html: layout({
      brand,
      preheader: `Your code is ${code} — it expires in 10 minutes.`,
      heading: "Confirm your email",
      paragraphs: [
        "Enter this code on StickyPie to finish creating your account:",
        `<span style="display:inline-block;font-size:30px;font-weight:800;letter-spacing:8px;color:#111827;background:#f6f7f9;border-radius:12px;padding:12px 20px">${code}</span>`,
        "The code expires in 10 minutes. Never share it with anyone — StickyPie will never ask you for it.",
      ],
      footnote: `You're getting this because someone started creating a StickyPie account with this email. Not you? Just ignore this email — no account is created without the code.`,
    }),
    text: [
      `Your StickyPie verification code: ${code}`,
      "",
      "Enter it on StickyPie to finish creating your account. It expires in 10 minutes.",
      "Not you? Ignore this email — no account is created without the code.",
    ].join("\n"),
  };
}

/** Sent by the storefront right after a shopper creates an account. */
export function welcomeEmail(brand: EmailBrand, name: string): EmailContent {
  const first = name.trim().split(/\s+/)[0] ?? "";
  const greeting = first ? `Welcome aboard, ${escapeHtml(first)}!` : "Welcome aboard!";
  return {
    subject: "Welcome to StickyPie — your sticker stash starts here ✨",
    html: layout({
      brand,
      preheader: "Your account is ready — check out faster and track every order.",
      heading: greeting,
      paragraphs: [
        "Your StickyPie account is ready. Use it to check out faster and follow every order — from packing to your doorstep.",
        `Your order history and live tracking are always in <a href="${brand.siteUrl}/account" style="color:${brand.colors.brand};text-decoration:none;font-weight:600">My orders</a>.`,
      ],
      cta: { label: "Browse stickers", url: `${brand.siteUrl}/stickers` },
      footnote: `You're getting this because an account was created with this email at ${brand.siteUrl.replace(/^https?:\/\//, "")}. Not you? Write to <a href="mailto:${brand.supportEmail}" style="color:${brand.colors.brand};text-decoration:none">${brand.supportEmail}</a> and we'll sort it out.`,
    }),
    text: [
      first ? `Welcome aboard, ${first}!` : "Welcome aboard!",
      "",
      "Your StickyPie account is ready. Use it to check out faster and follow every order.",
      `Browse stickers: ${brand.siteUrl}/stickers`,
      `My orders: ${brand.siteUrl}/account`,
      "",
      `Not you? Write to ${brand.supportEmail}.`,
    ].join("\n"),
  };
}

/**
 * Supabase "Reset password" template. Supabase fills in the link, so the
 * default keeps its {{ .ConfirmationURL }} placeholder.
 */
export function resetPasswordEmail(
  brand: EmailBrand,
  link = "{{ .ConfirmationURL }}"
): EmailContent {
  return {
    subject: "Reset your StickyPie password",
    html: layout({
      brand,
      preheader: "Choose a new password — this link works once.",
      heading: "Reset your password",
      paragraphs: [
        "We got a request to reset the password for your StickyPie account. Tap the button to choose a new one.",
      ],
      cta: { label: "Choose a new password", url: link },
      afterCta: "The link works once and expires after an hour.",
      footnote:
        "Didn't ask for this? You can safely ignore this email — your password stays the same.",
    }),
    text: `Reset your StickyPie password: ${link}\n\nThe link works once and expires after an hour. Didn't ask for this? Ignore this email.`,
  };
}

function paragraphsOf(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, "<br>");
}

/** Our reply to a contact-form message, with the link to the shopper's conversation page. */
export function contactReplyEmail(
  brand: EmailBrand,
  opts: { name: string; reply: string; original: string; threadUrl: string }
): EmailContent {
  const first = opts.name.trim().split(/\s+/)[0] ?? "";
  const quoted = opts.original.length > 600 ? `${opts.original.slice(0, 600)}…` : opts.original;
  return {
    subject: "StickyPie replied to your message",
    html: layout({
      brand,
      preheader: opts.reply.slice(0, 120),
      heading: first ? `Hi ${escapeHtml(first)}, we replied` : "We replied to your message",
      paragraphs: [
        `<span style="display:block;color:#15161e;font-size:15px;line-height:1.65">${paragraphsOf(opts.reply)}</span>`,
        `<span style="display:block;margin-top:6px;padding:10px 14px;border-left:3px solid #e4e7ee;font-size:13px;color:#64708a">You wrote:<br>${paragraphsOf(quoted)}</span>`,
      ],
      cta: { label: "Reply to StickyPie", url: opts.threadUrl },
      afterCta: "Tap the button to see the whole conversation and write back.",
      footnote: "You're getting this because you sent us a message on StickyPie. Your conversation link is private: please don't share it.",
    }),
    text: [
      first ? `Hi ${first},` : "Hi,",
      "",
      opts.reply,
      "",
      "Reply to StickyPie or see the whole conversation:",
      opts.threadUrl,
      "",
      "You wrote:",
      quoted,
    ].join("\n"),
  };
}

type PaymentReminder = {
  name: string;
  /** "SP-1EB188F5" */
  code: string;
  /** Already formatted, e.g. "₹506". */
  total: string;
  /** One short line per item, e.g. "Lady Justice × 1". */
  items: string[];
  /** The order page, where "Pay now" opens payment for this same order. */
  payUrl: string;
  /** Days the link can still be paid from. */
  days: number;
};

/** "Your order is waiting": sent from admin for an order that was never paid. */
export function paymentReminderEmail(brand: EmailBrand, opts: PaymentReminder): EmailContent {
  const first = opts.name.trim().split(/\s+/)[0] ?? "";
  const shown = opts.items.slice(0, 6);
  const more = opts.items.length - shown.length;
  const lines = [...shown, ...(more > 0 ? [`and ${more} more`] : [])];
  return {
    subject: `Your StickyPie order ${opts.code} is waiting`,
    html: layout({
      brand,
      preheader: `Your order is saved. Pay ${opts.total} to confirm it.`,
      heading: first ? `Hi ${escapeHtml(first)}, your order is waiting` : "Your order is waiting",
      paragraphs: [
        `You started order <strong style="color:${INK}">${escapeHtml(opts.code)}</strong> on StickyPie, but the payment wasn't completed. No money was taken, and we've kept the order saved for you.`,
        `<span style="display:block;padding:12px 14px;border-radius:12px;background:${PAGE};color:${INK};font-size:14px;line-height:1.7">${lines.map(escapeHtml).join("<br>")}<br><strong>Total ${escapeHtml(opts.total)}</strong></span>`,
        "Finish paying and we'll start making it right away. UPI, cards and NetBanking all work.",
      ],
      cta: { label: `Pay ${opts.total} now`, url: opts.payUrl },
      afterCta: `This link opens your order and works for ${opts.days} days. Need a change or have a question? Just reply to this email.`,
      footnote:
        "You're getting this because an order was started on StickyPie with this email. Changed your mind? Ignore this email and nothing is charged. Your order link is private: please don't share it.",
    }),
    text: paymentReminderText(opts),
  };
}

/** The same reminder as a short plain message (WhatsApp / SMS, and the email's text part). */
export function paymentReminderText(opts: PaymentReminder): string {
  const first = opts.name.trim().split(/\s+/)[0] ?? "";
  return [
    first ? `Hi ${first},` : "Hi,",
    "",
    `Your StickyPie order ${opts.code} (${opts.total}) is saved, but the payment wasn't completed. No money was taken.`,
    "",
    "Finish paying here and we'll start making it right away:",
    opts.payUrl,
    "",
    `The link works for ${opts.days} days. Any question, just reply here.`,
    "StickyPie",
  ].join("\n");
}
