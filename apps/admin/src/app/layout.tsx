import type { Metadata, Viewport } from "next";
import { Fredoka, Inter } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/toast";

const fredoka = Fredoka({ subsets: ["latin"], variable: "--font-fredoka" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: {
    default: "StickyPie Admin",
    template: "%s · StickyPie Admin",
  },
  description: "Inventory, catalog and order management for StickyPie.",
  robots: { index: false, follow: false },
  // Pictures load with no Referer, so Cloudflare hotlink protection on the
  // picture domain (which blocks other sites' Referers) never blocks the admin.
  referrer: "no-referrer",
  // Served from public/ as-is: Next's app/favicon.ico processing rejects
  // this icon file (its embedded PNGs are RGB, not RGBA).
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
    ],
    apple: { url: "/icons/apple-touch-icon.png", sizes: "180x180" },
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0a11",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fredoka.variable} ${inter.variable}`}>
      <body className="bg-ink font-sans text-snow antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
