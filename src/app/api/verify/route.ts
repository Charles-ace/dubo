import bs58 from "bs58";
import { NextRequest, NextResponse } from "next/server";
import { getDevnetConnection } from "@/lib/devnet";
import { SPL_MEMO_PROGRAM_ID } from "@/lib/config";

export async function GET(req: NextRequest) {
  const sig = req.nextUrl.searchParams.get("tx")?.trim();
  let isValidSig = false;
  if (sig && /^[1-9A-HJ-NP-Za-km-z]{80,96}$/.test(sig)) {
    try {
      isValidSig = bs58.decode(sig).length === 64;
    } catch {
      isValidSig = false;
    }
  }
  if (!sig || !isValidSig) {
    return NextResponse.json({ error: "Valid Devnet transaction signature ?tx=... is required." }, { status: 400 });
  }

  try {
    const conn = getDevnetConnection();
    const parsedTx = await conn.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0 });
    if (!parsedTx) {
      return NextResponse.json({ error: "Transaction not found on Devnet." }, { status: 404 });
    }

    const ixs = parsedTx.transaction.message.instructions;
    const transfers: Array<{ mint: string; destination: string; uiAmountString: string; amount: string }> = [];
    let memoText: string | null = null;

    for (const ix of ixs) {
      const anyIx = ix as unknown as {
        program?: string;
        programId?: { toBase58?: () => string };
        parsed?: { type?: string; info?: Record<string, unknown> } | string;
      };
      if (typeof anyIx.parsed === "object" && anyIx.parsed?.type === "transferChecked") {
        const info = anyIx.parsed.info ?? {};
        const tokAmt = (info.tokenAmount as { uiAmountString?: string; amount?: string } | undefined) ?? {};
        transfers.push({
          mint: String(info.mint ?? ""),
          destination: String(info.destination ?? ""),
          uiAmountString: String(tokAmt.uiAmountString ?? ""),
          amount: String(tokAmt.amount ?? ""),
        });
      } else if (
        anyIx.program === "spl-memo" ||
        anyIx.programId?.toBase58?.() === SPL_MEMO_PROGRAM_ID
      ) {
        if (typeof anyIx.parsed === "string") {
          memoText = anyIx.parsed;
        }
      }
    }

    // Fallback to logMessages if parsed memo string wasn't populated
    if (!memoText) {
      for (const log of parsedTx.meta?.logMessages ?? []) {
        const match = log.match(/Memo \(len \d+\): "([^"]+)"/);
        if (match) {
          memoText = match[1];
          break;
        }
      }
    }

    return NextResponse.json(
      {
        signature: sig,
        explorerUrl: `https://explorer.solana.com/tx/${sig}?cluster=devnet`,
        slot: parsedTx.slot,
        blockTime: parsedTx.blockTime,
        memoText,
        instructionCount: ixs.length,
        transfers,
      },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to verify Devnet transaction.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
