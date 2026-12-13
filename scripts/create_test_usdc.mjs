import fs from "node:fs";
import path from "node:path";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { createMint, getMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";

import bs58 from "bs58";

const WALLET_PATH = process.env.SPONSOR_WALLET_PATH || path.resolve(process.cwd(), "devnet-wallet.json");
const EXISTING = {
  NVDA: "ABU2R6yNJZAiMbNWfcxDa8bHsuRLqs5zjh78H6fGFM8R",
  TSLA: "HHbb9TPQwnA4UzV63w3jAiUCMZjErDiP6GojsSLrS2mV",
  GOLD: "B2ULUPg2wUUfQqnekvYDjpzaUjcJrHnhZraENKgaaqiQ",
};

const secretEnv = (process.env.SPONSOR_WALLET_SECRET || "").trim();
const sponsorKp = secretEnv
  ? secretEnv.startsWith("[")
    ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secretEnv)))
    : Keypair.fromSecretKey(bs58.decode(secretEnv))
  : Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(WALLET_PATH, "utf8"))));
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
