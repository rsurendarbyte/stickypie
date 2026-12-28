// Payment reminder for an unpaid order: returns the customer's pay link and a
// ready message (for WhatsApp), and with email: true the storefront emails it.
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/data";
import { remindStorefront } from "@/lib/storefront-notify";

const body = z.object({ email: z.boolean().default(false) });

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.res;
  const { id } = await ctx.params;
  const parsed = body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    return NextResponse.json(await remindStorefront(id, parsed.data.email));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Couldn't make the reminder" },
      { status: 400 }
    );
  }
}
