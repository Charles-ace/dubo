import fs from "node:fs";
import path from "node:path";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { createMint, getMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";

const WALLET_PATH = "C:\\Users\\akpan\\.gemini\\antigravity\\scratch\\flitch-probe\\devnet-wallet.json";
const EXISTING = {
  NVDA: "ABU2R6yNJZAiMbNWfcxDa8bHsuRLqs5zjh78H6fGFM8R",
  TSLA: "HHbb9TPQwnA4UzV63w3jAiUCMZjErDiP6GojsSLrS2mV",
  GOLD: "B2ULUPg2wUUfQqnekvYDjpzaUjcJrHnhZraENKgaaqiQ",
};

const raw = JSON.parse(fs.readFileSync(WALLET_PATH, "utf8"));
const sponsorKp = Keypair.fromSecretKey(Uint8Array.from(raw));
const conn = new Connection("https://api.devnet.solana.com", "confirmed");

for (const [k, addr] of Object.entries(EXISTING)) {
  const info = await getMint(conn, new PublicKey(addr));
  console.log(`EXISTING_MINT_${k}=${addr} decimals=${info.decimals}`);
}

const usdcMint = await createMint(conn, sponsorKp, sponsorKp.publicKey, null, 6);
const sponsorUsdcAta = await getOrCreateAssociatedTokenAccount(conn, sponsorKp, usdcMint, sponsorKp.publicKey);
await mintTo(conn, sponsorKp, usdcMint, sponsorUsdcAta.address, sponsorKp, 10_000_000_000_000n);
const usdcInfo = await getMint(conn, usdcMint);
console.log(`NEW_TEST_USDC_MINT=${usdcMint.toBase58()} decimals=${usdcInfo.decimals}`);
console.log(`SPONSOR_USDC_ATA=${sponsorUsdcAta.address.toBase58()}`);
