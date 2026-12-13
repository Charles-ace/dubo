import bs58 from "bs58";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  getMint,
} from "@solana/spl-token";
import { DEVNET_MINTS, SPL_MEMO_PROGRAM_ID } from "./config";
import { canonicalizeJson, sha256Hex } from "./canonical";

export interface DevnetSliceAllocation {
  asset: "NVDA" | "TSLA" | "GOLD" | "USDC";
  usdAmount: number;
}

export interface DevnetSettlementInput {
  recipientAddress?: string;
  allocations: DevnetSliceAllocation[];
  evidencePayload: unknown;
  devnetMints?: { NVDA: string; TSLA: string; GOLD: string; USDC: string };
}

export interface DevnetSettlementResult {
  recipientAddress: string;
  ephemeralRecipient: boolean;
  sponsorAddress: string;
  remainingSponsorSol: number;
  txSignature: string;
  explorerUrl: string;
  sha256Memo: string;
  canonicalEvidenceJson: string;
  verifiedDecimals: Record<string, number>;
  transfers: Array<{
    asset: string;
    mint: string;
    destinationAta: string;
    uiAmount: number;
    rawAmount: string;
    decimals: number;
  }>;
}

const MIN_SPONSOR_SOL = 0.1;

function loadSponsorKeypair(): Keypair {
  const raw = process.env.SPONSOR_WALLET_SECRET?.trim();
  if (!raw) {
    throw new Error("SPONSOR_WALLET_SECRET is not configured in environment.");
  }
  try {
    if (raw.startsWith("[")) {
      const arr = JSON.parse(raw) as number[];
      return Keypair.fromSecretKey(Uint8Array.from(arr));
    }
    return Keypair.fromSecretKey(bs58.decode(raw));
  } catch {
    throw new Error("SPONSOR_WALLET_SECRET could not be parsed as a valid Solana keypair.");
  }
}

export function getDevnetConnection(): Connection {
  const rpcUrl = process.env.SOLANA_DEVNET_RPC_URL?.trim() || "https://api.devnet.solana.com";
  return new Connection(rpcUrl, "confirmed");
}

export async function settleDevnetComposition(
  input: DevnetSettlementInput
): Promise<DevnetSettlementResult> {
  const sponsorKp = loadSponsorKeypair();
  const conn = getDevnetConnection();

  let recipientPubkey: PublicKey;
  let ephemeralRecipient = false;
  if (input.recipientAddress && input.recipientAddress.trim().length > 0) {
    try {
      recipientPubkey = new PublicKey(input.recipientAddress.trim());
    } catch {
      throw new Error("Invalid recipientAddress: must be a valid base58 Solana public key.");
    }
  } else {
    // Generate ephemeral recipient and discard secret key immediately
    recipientPubkey = Keypair.generate().publicKey;
    ephemeralRecipient = true;
  }

  const lamports = await conn.getBalance(sponsorKp.publicKey);
  const solBalance = lamports / LAMPORTS_PER_SOL;
  if (solBalance < MIN_SPONSOR_SOL) {
    throw new Error(
      `Sponsor Devnet SOL balance (${solBalance.toFixed(4)} SOL) is below minimum ${MIN_SPONSOR_SOL} SOL.`
    );
  }

  const mintMap = input.devnetMints ?? DEVNET_MINTS;
  const nonZeroSlices = input.allocations.filter((a) => a.usdAmount > 0);
  if (nonZeroSlices.length === 0) {
    throw new Error("At least one non-zero allocation is required.");
  }

  const canonicalEvidenceJson = canonicalizeJson(input.evidencePayload);
  const sha256Memo = await sha256Hex(canonicalEvidenceJson);

  const tx = new Transaction();
  const verifiedDecimals: Record<string, number> = {};
  const transfers: DevnetSettlementResult["transfers"] = [];

  for (const slice of nonZeroSlices) {
    const mintAddr = mintMap[slice.asset];
    if (!mintAddr || mintAddr.startsWith("PENDING")) {
      throw new Error(`Devnet mint for ${slice.asset} is not configured.`);
    }
    const mintPubkey = new PublicKey(mintAddr);
    const mintInfo = await getMint(conn, mintPubkey);
    const decimals = mintInfo.decimals;
    verifiedDecimals[slice.asset] = decimals;

    const sponsorAta = getAssociatedTokenAddressSync(mintPubkey, sponsorKp.publicKey);
    const destAta = getAssociatedTokenAddressSync(mintPubkey, recipientPubkey);

    // 1. Idempotent ATA creation inside the SAME atomic tx
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(
        sponsorKp.publicKey,
        destAta,
        recipientPubkey,
        mintPubkey
      )
    );

    // Demo scaling: 1 Devnet test token = $1 USD slice value
    const rawAmount = BigInt(Math.round(slice.usdAmount * 10 ** decimals));
    if (rawAmount <= 0n) continue;

    // 2. Checked SPL transfer
    tx.add(
      createTransferCheckedInstruction(
        sponsorAta,
        mintPubkey,
        destAta,
        sponsorKp.publicKey,
        rawAmount,
        decimals
      )
    );

    transfers.push({
      asset: slice.asset,
      mint: mintAddr,
      destinationAta: destAta.toBase58(),
      uiAmount: slice.usdAmount,
      rawAmount: rawAmount.toString(),
      decimals,
    });
  }

  // 3. SPL Memo with exact SHA-256 hex digest of canonical evidence JSON
  tx.add(
    new TransactionInstruction({
      keys: [{ pubkey: sponsorKp.publicKey, isSigner: true, isWritable: true }],
      programId: new PublicKey(SPL_MEMO_PROGRAM_ID),
      data: Buffer.from(sha256Memo, "utf8"),
    })
  );

  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = sponsorKp.publicKey;
  tx.sign(sponsorKp);

  const txSignature = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  // Poll via HTTP instead of WebSocket signatureSubscribe so Vercel serverless / Next.js never stalls
  const deadline = Date.now() + 25_000;
  let confirmed = false;
  while (Date.now() < deadline) {
    const st = await conn.getSignatureStatuses([txSignature]);
    const val = st.value[0];
    if (val?.err) {
      throw new Error(`Devnet transaction failed: ${JSON.stringify(val.err)}`);
    }
    if (val?.confirmationStatus === "confirmed" || val?.confirmationStatus === "finalized") {
      confirmed = true;
      break;
    }
    const bh = await conn.getBlockHeight("confirmed");
    if (bh > lastValidBlockHeight) break;
    await new Promise((r) => setTimeout(r, 800));
  }
  if (!confirmed) {
    throw new Error(`Devnet transaction ${txSignature} did not confirm before timeout or blockhash expiry.`);
  }
  const remainingSponsorSol = (await conn.getBalance(sponsorKp.publicKey)) / LAMPORTS_PER_SOL;

  return {
    recipientAddress: recipientPubkey.toBase58(),
    ephemeralRecipient,
    sponsorAddress: sponsorKp.publicKey.toBase58(),
    remainingSponsorSol,
    txSignature,
    explorerUrl: `https://explorer.solana.com/tx/${txSignature}?cluster=devnet`,
    sha256Memo,
    canonicalEvidenceJson,
    verifiedDecimals,
    transfers,
  };
}
