import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  getMint,
  mintTo,
} from "@solana/spl-token";

const REPO_DIR = "C:\\Users\\akpan\\.gemini\\antigravity\\scratch\\solana-rwa-composer";
const WALLET_PATH = "C:\\Users\\akpan\\.gemini\\antigravity\\scratch\\flitch-probe\\devnet-wallet.json";
const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

const DEVNET_MINTS = {
  NVDA: "ABU2R6yNJZAiMbNWfcxDa8bHsuRLqs5zjh78H6fGFM8R",
  TSLA: "HHbb9TPQwnA4UzV63w3jAiUCMZjErDiP6GojsSLrS2mV",
  GOLD: "B2ULUPg2wUUfQqnekvYDjpzaUjcJrHnhZraENKgaaqiQ",
  USDC: "H4RrhqtrHVJW2BYryG9Te6W1zzKNvUFzHQFyPb1Y6aXL",
};

function canonicalizeJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((x) => (x === undefined ? "null" : canonicalizeJson(x))).join(",")}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(value[k])}`).join(",")}}`;
}

function sha256Hex(canonical) {
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}

const raw = JSON.parse(fs.readFileSync(WALLET_PATH, "utf8"));
const sponsorKp = Keypair.fromSecretKey(Uint8Array.from(raw));
const conn = new Connection("https://api.devnet.solana.com", "confirmed");

// Top up sponsor ATAs for the 3 existing mints so $5k/$20k 1:1 test transfers succeed
for (const asset of ["NVDA", "TSLA", "GOLD"]) {
  const mintPk = new PublicKey(DEVNET_MINTS[asset]);
  const ata = getAssociatedTokenAddressSync(mintPk, sponsorKp.publicKey);
  await mintTo(conn, sponsorKp, mintPk, ata, sponsorKp, 100_000_000_000n);
}

const mintDecimals = {};
for (const [asset, addr] of Object.entries(DEVNET_MINTS)) {
  const info = await getMint(conn, new PublicKey(addr));
  mintDecimals[asset] = info.decimals;
}

async function runAtomicDeposit(label, allocations, evidencePayload) {
  const recipientKp = Keypair.generate(); // fresh 0-SOL address, never signs
  const recipientPk = recipientKp.publicKey;
  const canonical = canonicalizeJson(evidencePayload);
  const hash = sha256Hex(canonical);

  const tx = new Transaction();
  for (const { asset, usd } of allocations) {
    if (usd <= 0) continue;
    const mintPk = new PublicKey(DEVNET_MINTS[asset]);
    const dec = mintDecimals[asset];
    const srcAta = getAssociatedTokenAddressSync(mintPk, sponsorKp.publicKey);
    const dstAta = getAssociatedTokenAddressSync(mintPk, recipientPk);
    tx.add(createAssociatedTokenAccountIdempotentInstruction(sponsorKp.publicKey, dstAta, recipientPk, mintPk));
    tx.add(createTransferCheckedInstruction(srcAta, mintPk, dstAta, sponsorKp.publicKey, BigInt(Math.round(usd * 10 ** dec)), dec));
  }
  tx.add(
    new TransactionInstruction({
      keys: [{ pubkey: sponsorKp.publicKey, isSigner: true, isWritable: true }],
      programId: MEMO_PROGRAM_ID,
      data: Buffer.from(hash, "utf8"),
    })
  );

  const sig = await sendAndConfirmTransaction(conn, tx, [sponsorKp]);
  // Read back with getParsedTransaction (jsonParsed)
  const parsedTx = await conn.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0 });
  const ixs = parsedTx?.transaction?.message?.instructions ?? [];
  const ixSummary = ixs.map((ix) => ({
    program: ix.program ?? ix.programId?.toBase58?.() ?? String(ix.programId),
    type: ix.parsed?.type ?? "raw/memo",
  }));
  const memoLogs = (parsedTx?.meta?.logMessages ?? []).filter((l) => l.includes("Memo"));
  const memoMatches = memoLogs.some((l) => l.includes(hash));

  const evDir = path.join(REPO_DIR, "fixtures", "evidence");
  fs.mkdirSync(evDir, { recursive: true });
  fs.writeFileSync(
    path.join(evDir, `${hash}.json`),
    JSON.stringify({
      id: hash,
      sha256: hash,
      canonicalJson: canonical,
      payload: evidencePayload,
      txSignature: sig,
      explorerUrl: `https://explorer.solana.com/tx/${sig}?cluster=devnet`,
      createdAtUtc: new Date().toISOString(),
      storageMode: "repo-fixture",
    }, null, 2)
  );

  return {
    label,
    recipient: recipientPk.toBase58(),
    signature: sig,
    explorerUrl: `https://explorer.solana.com/tx/${sig}?cluster=devnet`,
    instructionCount: ixs.length,
    instructions: ixSummary,
    sha256: hash,
    memoMatches,
  };
}

// Run 1: Normal split ($15,000 at 1.0% cap -> $5,000 NVDAx, $5,000 TSLAx, $5,000 PAXG, $0 USDC)
const run1 = await runAtomicDeposit(
  "normal_split_15k_1pct_cap",
  [
    { asset: "NVDA", usd: 5000 },
    { asset: "TSLA", usd: 5000 },
    { asset: "GOLD", usd: 5000 },
  ],
  {
    app: "FLITCH",
    mode: "normal_split",
    depositUsd: 15000,
    maxExitCostPct: 1.0,
    picks: { NVDA: "NVDAx", TSLA: "TSLAx", GOLD: "PAXG" },
    allocations: { NVDA: 5000, TSLA: 5000, GOLD: 5000, USDC: 0 },
    timestampUtc: new Date().toISOString(),
  }
);

// Run 2: Tighter 0.30% cap on $20,000 Gold-heavy or $60,000 equal split -> CAP overflow into test-USDC
// At $20,000 per asset with 0.30% cap: NVDAx (0.50% > 0.30%) caps to $500? Wait: NVDAx at $500 is 0.407% > 0.30% -> $0; TSLAx at $20k is 0.048% <= 0.30% -> $20,000; PAXG at $20k is 0.417% > 0.30% -> steps down to $500 (0.124% <= 0.30%)! Overflow ($20,000 + $19,500 = $39,500) goes to test-USDC!
const run2 = await runAtomicDeposit(
  "cap_overflow_60k_030pct_cap",
  [
    { asset: "TSLA", usd: 20000 },
    { asset: "GOLD", usd: 500 },
    { asset: "USDC", usd: 39500 },
  ],
  {
    app: "FLITCH",
    mode: "cap_overflow",
    depositUsd: 60000,
    maxExitCostPct: 0.3,
    picks: { NVDA: null, TSLA: "TSLAx", GOLD: "PAXG" },
    allocations: { NVDA: 0, TSLA: 20000, GOLD: 500, USDC: 39500 },
    timestampUtc: new Date().toISOString(),
  }
);

const remSol = (await conn.getBalance(sponsorKp.publicKey)) / LAMPORTS_PER_SOL;
const out = {
  testUsdcMint: DEVNET_MINTS.USDC,
  verifiedDecimals: mintDecimals,
  remainingSponsorSol: remSol,
  runs: [run1, run2],
};
fs.writeFileSync(path.join(REPO_DIR, "fixtures", "step3_devnet_proofs.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
