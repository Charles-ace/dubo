import { NextRequest, NextResponse } from "next/server";
import { settleDevnetComposition, DevnetSliceAllocation } from "@/lib/devnet";
import { saveLiveEvidence } from "@/lib/evidence-store";

// Note: On Vercel Hobby serverless, in-memory Maps reset on cold starts.
const ipWindowMap = new Map<string, { count: number; resetAt: number }>();
const dailyRunState = { day: "", count: 0 };

const MAX_PER_IP_PER_MIN = 5;
const MAX_DAILY_RUNS = 50;

function checkGuards(ip: string): string | null {
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  if (dailyRunState.day !== today) {
    dailyRunState.day = today;
    dailyRunState.count = 0;
  }
  if (dailyRunState.count >= MAX_DAILY_RUNS) {
    return "Daily Devnet demo run cap reached.";
  }

  const entry = ipWindowMap.get(ip);
  if (!entry || now > entry.resetAt) {
    ipWindowMap.set(ip, { count: 1, resetAt: now + 60_000 });
  } else {
    if (entry.count >= MAX_PER_IP_PER_MIN) {
      return "Per-IP rate limit exceeded (max 5 requests/minute).";
    }
    entry.count++;
  }
  dailyRunState.count++;
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const guardErr = checkGuards(ip);
    if (guardErr) {
      return NextResponse.json({ error: guardErr }, { status: 429 });
    }

    const body = (await req.json()) as {
      recipientAddress?: string;
      allocations?: DevnetSliceAllocation[];
      evidencePayload?: unknown;
    };

    if (!Array.isArray(body.allocations) || body.allocations.length === 0) {
      return NextResponse.json({ error: "allocations array is required." }, { status: 400 });
    }

    const result = await settleDevnetComposition({
      recipientAddress: body.recipientAddress,
      allocations: body.allocations,
      evidencePayload: body.evidencePayload ?? {
        timestampUtc: new Date().toISOString(),
        allocations: body.allocations,
      },
    });

    saveLiveEvidence({
      id: result.sha256Memo,
      sha256: result.sha256Memo,
      canonicalJson: result.canonicalEvidenceJson,
      payload: body.evidencePayload,
      txSignature: result.txSignature,
      explorerUrl: result.explorerUrl,
      createdAtUtc: new Date().toISOString(),
      storageMode: "ephemeral-tmp",
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Settlement failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
