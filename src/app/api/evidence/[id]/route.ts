import { NextRequest, NextResponse } from "next/server";
import { loadEvidence } from "@/lib/evidence-store";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const record = loadEvidence(id);
  if (!record) {
    return NextResponse.json(
      {
        error: "Evidence record not found.",
        note: "Committed scheduled runs persist in repo fixtures; live interactive runs use ephemeral serverless storage and are returned directly in POST /api/deposit.",
      },
      { status: 404 }
    );
  }
  return NextResponse.json(record, { status: 200 });
}
