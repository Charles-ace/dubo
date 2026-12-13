import { NextRequest, NextResponse } from "next/server";
import { loadEvidence } from "@/lib/evidence-store";

const SHA256_HEX_RE = /^[a-f0-9]{64}$/;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!SHA256_HEX_RE.test(id)) {
    return NextResponse.json(
      { error: "Invalid evidence id: must be a 64-character lowercase SHA-256 hex digest." },
      { status: 400 }
    );
  }

  const record = loadEvidence(id);
  if (!record) {
    return NextResponse.json(
      {
        error: "Evidence record not found.",
        note: "Committed scheduled runs persist in data/evidence/; live interactive runs use ephemeral /tmp storage and are returned directly in POST /api/deposit.",
      },
      { status: 404 }
    );
  }
  return NextResponse.json(record, { status: 200 });
}
