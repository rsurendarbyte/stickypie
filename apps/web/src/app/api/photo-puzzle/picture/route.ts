import { NextResponse } from "next/server";
import { LinkError, pictureFromLink } from "@/lib/link-picture";

// Photo puzzle: fetches a picture from a link the shopper pasted or shared
// (a picture address, or a post page on Pinterest, Facebook, X, YouTube…: its
// preview picture, og:image). The bytes go back to the page, which crops them
// in the browser; nothing is stored here. Instagram and other sites that hide
// posts behind a login give nothing, and the page then asks for an upload.

export async function GET(req: Request) {
  // the page asks with this header, so other sites can't use this as a free picture proxy
  if (req.headers.get("x-stickypie") !== "photo-puzzle") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const raw = new URL(req.url).searchParams.get("url") ?? "";
  if (!raw || raw.length > 2000) return NextResponse.json({ error: "Paste a link first." }, { status: 400 });
  try {
    const { bytes, type } = await pictureFromLink(raw);
    return new Response(bytes as BodyInit, {
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff" },
    });
  } catch (err) {
    const message =
      err instanceof LinkError
        ? err.message
        : err instanceof Error && err.name === "TimeoutError"
          ? "That site took too long to answer. Save the photo and upload it instead."
          : "Couldn't get a picture from that link. Save the photo and upload it instead.";
    if (!(err instanceof LinkError)) console.error("[photo-puzzle picture]", err);
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
