import { NextResponse } from "next/server";
import { promosSchema } from "@stickypie/shared";
import { requireAdminApi } from "@/lib/data";

/** Saves the partner promotions (the whole list). */
export async function PUT(req: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.res;
  const parsed = promosSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the promotions" }, { status: 400 });
  }
  try {
    return NextResponse.json({ promos: await auth.driver.updatePromos(parsed.data) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not save" }, { status: 400 });
  }
}
