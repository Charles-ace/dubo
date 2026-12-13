import json
import os
import time
import urllib.request
import urllib.error
from datetime import datetime, timezone

REPO_DIR = r"C:\Users\akpan\.gemini\antigravity\scratch\solana-rwa-composer"
FIXTURES_DIR = os.path.join(REPO_DIR, "fixtures")
USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"

# Pre-check 2: Check local UTC vs Jupiter server Date header & x-ratelimit-reset
def get_jup(url):
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "SolanaRwaComposer/1.0"})
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            ms = round((time.perf_counter() - t0) * 1000, 1)
            hdrs = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, ms, hdrs, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        ms = round((time.perf_counter() - t0) * 1000, 1)
        hdrs = {k.lower(): v for k, v in e.headers.items()} if e.headers else {}
        return e.code, ms, hdrs, e.read().decode("utf-8", errors="replace")[:500]

# Pre-check 3: Confirm tokens/multi_14 fields for NVDA(Sec), TSLAon, TSLA(Sec), JPGC
multi = json.load(open(os.path.join(FIXTURES_DIR, "cg_tokens_multi_14.json"), encoding="utf-8"))
by_addr = {d["attributes"]["address"]: d for d in multi.get("data", [])}
check3_mints = {
    "NVDA(Sec)": "6yqHep7MGiy3tTkQv54BkjiATGdVszWZCp36j1VPCsF3",
    "TSLAon": "KeGv7bsfR4MheC1CkmnAVceoApjrkvBhHYjWb67ondo",
    "TSLA(Sec)": "HMgreFGFGZswE8L2zF2hNeWaSunwFAV93gWiTB9tjFUv",
    "JPGC": "JPGCPKWfGCEMRraSKhsCcn1qvs7qVaLjmq6ihveXn62",
}
print("=== PRECHECK 3: CG TOKENS_MULTI_14 ===")
for sym, m in check3_mints.items():
    item = by_addr.get(m)
    if not item:
        print(f"  {sym}: OMITTED")
    else:
        a = item.get("attributes", {})
        tp = item.get("relationships", {}).get("top_pools", {}).get("data", [])
        print(f"  {sym}: price_usd={a.get('price_usd')} total_reserve_in_usd={a.get('total_reserve_in_usd')} top_pools_count={len(tp)}")

# Pre-check 4: NVDAx, NVDA(BP), NVDAon from step1_probe_summary.json
s1 = json.load(open(os.path.join(FIXTURES_DIR, "step1_probe_summary.json"), encoding="utf-8"))
print("\n=== PRECHECK 4: NVDAx, NVDA(BP), NVDAon v2/order ($20k) ===")
for w in s1["wrappers"]:
    if w["symbol"] in ("NVDAx", "NVDA(BP)", "NVDAon"):
        v2_20k = w["jup_v2"]["20000"]
        print(f"  {w['symbol']}: cg_price_usd={w['price_usd']} | v2_20k_out_usd={v2_20k.get('out_usd')} | priceImpactPct={v2_20k.get('priceImpactPct')} | router={v2_20k.get('router')}")

# Also probe v2/order once for NVDAon $20k to get raw inUsdValue & outUsdValue + check v1 vs v2 rate-limit headers
nvdaon_mint = "gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo"
nvdaon_raw = int(round((20000 / 132.9816498641) * (10 ** 9)))
st_v1, _, rh_v1, _ = get_jup(f"https://api.jup.ag/swap/v1/quote?inputMint=Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh&outputMint={USDC_MINT}&amount=100000000&slippageBps=100&maxAccounts=64")
time.sleep(1.2)
st_v2, _, rh_v2, d_nvdaon = get_jup(f"https://api.jup.ag/swap/v2/order?inputMint={nvdaon_mint}&outputMint={USDC_MINT}&amount={nvdaon_raw}")
print("\n=== PRECHECK 2 & 3: RATE LIMIT HEADERS & CLOCKS ===")
print("  local_utc_now:", datetime.now(timezone.utc).isoformat())
print("  v1/quote headers:", {k: rh_v1.get(k) for k in ("date", "x-ratelimit-remaining", "x-ratelimit-current", "x-ratelimit-reset")})
print("  v2/order headers:", {k: rh_v2.get(k) for k in ("date", "x-ratelimit-remaining", "x-ratelimit-current", "x-ratelimit-reset")})
if rh_v2.get("x-ratelimit-reset"):
    rst = int(rh_v2["x-ratelimit-reset"])
    print("  v2 x-ratelimit-reset UTC:", datetime.fromtimestamp(rst, timezone.utc).isoformat())
if isinstance(d_nvdaon, dict):
    print(f"  NVDAon $20k raw v2/order: inUsdValue={d_nvdaon.get('inUsdValue')} outUsdValue={d_nvdaon.get('outUsdValue')} priceImpactPct={d_nvdaon.get('priceImpactPct')} router={d_nvdaon.get('router')}")

# Pre-check 5: $50,000 and $100,000 v2/order quotes for PAXG, XAUt0, DGLD, NVDAx, TSLAx
targets = ["PAXG", "XAUt0", "DGLD", "NVDAx", "TSLAx"]
extra_quotes = []
print("\n=== PRECHECK 5: $50k & $100k v2/order QUOTES ===")
for w in s1["wrappers"]:
    if w["symbol"] not in targets:
        continue
    sym = w["symbol"]
    mint = w["mint"]
    px = w["price_usd"]
    dec = w["decimals"]
    for usd in [50000, 100000]:
        time.sleep(1.2)
        raw_amt = int(round((usd / px) * (10 ** dec)))
        url = f"https://api.jup.ag/swap/v2/order?inputMint={mint}&outputMint={USDC_MINT}&amount={raw_amt}"
        st, ms, rh, data = get_jup(url)
        rem = rh.get("x-ratelimit-remaining")
        if rem is not None and int(rem) <= 2 and rh.get("x-ratelimit-reset"):
            wait_s = max(1, int(rh["x-ratelimit-reset"]) - int(time.time()) + 1)
            if wait_s <= 30:
                time.sleep(wait_s)
        out_usd = round(int(data["outAmount"]) / 1e6, 2) if isinstance(data, dict) and data.get("outAmount") else None
        pi = data.get("priceImpactPct") if isinstance(data, dict) else None
        router_imp = (-float(pi) * 100) if pi is not None else None
        shortfall = ((usd - out_usd) / usd * 100) if out_usd is not None else None
        eff_cost = max(shortfall, router_imp) if (shortfall is not None and router_imp is not None) else None
        row = {
            "symbol": sym, "slice_usd": usd, "status": st, "out_usd": out_usd,
            "inUsdValue": data.get("inUsdValue") if isinstance(data, dict) else None,
            "outUsdValue": data.get("outUsdValue") if isinstance(data, dict) else None,
            "priceImpactPct": pi,
            "routerImpactPct": round(router_imp, 4) if router_imp is not None else None,
            "shortfallVsCgPct": round(shortfall, 4) if shortfall is not None else None,
            "effectiveExitCostPct": round(eff_cost, 4) if eff_cost is not None else None,
            "router": data.get("router") if isinstance(data, dict) else None,
            "errorCode": data.get("errorCode") if isinstance(data, dict) else None,
            "server_date": rh.get("date"),
            "finished_utc": datetime.now(timezone.utc).isoformat(),
        }
        extra_quotes.append(row)
        print(f"  {sym} ${usd}: out=${out_usd} routerImp={row['routerImpactPct']}% shortfall={row['shortfallVsCgPct']}% eff={row['effectiveExitCostPct']}% router={row['router']} err={row['errorCode']}")

with open(os.path.join(FIXTURES_DIR, "precheck5_50k_100k.json"), "w", encoding="utf-8") as f:
    json.dump({"finished_utc": datetime.now(timezone.utc).isoformat(), "quotes": extra_quotes}, f, indent=2)
