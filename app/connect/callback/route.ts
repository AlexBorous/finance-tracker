import { NextResponse, type NextRequest } from "next/server";
import { finishCallback } from "@/lib/connect-callback";

export async function GET(req: NextRequest) {
  const next = await finishCallback(req.nextUrl.searchParams);
  return NextResponse.redirect(new URL(next, req.nextUrl.origin));
}
