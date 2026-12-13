import { NextResponse } from "next/server";
import { loadDecisionLog } from "@/lib/snapshot-store";

export async function GET() {
  const entries = loadDecisionLog();
  return NextResponse.json({ entries }, { status: 200 });
}
