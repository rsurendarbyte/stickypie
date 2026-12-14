import { NextResponse } from "next/server";

// Share to StickyPie without the service worker (it normally answers this in
// the phone, see public/sw.js): a shared link goes on to /photo-puzzle in the
// address; a shared photo can't be kept here, so the page asks for it again.
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const words = form ? [form.get("url"), form.get("text"), form.get("title")].filter((v) => typeof v === "string").join(" ") : "";
  const link = words.match(/https?:\/\/\S+/);
  const to = new URL(link ? `/photo-puzzle?url=${encodeURIComponent(link[0])}` : "/photo-puzzle", req.url);
  return NextResponse.redirect(to, 303);
}

export function GET(req: Request) {
  return NextResponse.redirect(new URL("/photo-puzzle", req.url), 303);
}
