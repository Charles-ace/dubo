import hashlib
import json
import os
import time
import urllib.request
import urllib.error
from datetime import datetime, timezone

REPO_DIR = r"C:\Users\akpan\.gemini\antigravity\scratch\solana-rwa-composer"
FIXTURES_DIR = os.path.join(REPO_DIR, "fixtures")
os.makedirs(FIXTURES_DIR, exist_ok=True)

# Read key from external flitch-probe/.env or env var (never copy .env into repo, never print key)
EXT_ENV = r"C:\Users\akpan\.gemini\antigravity\scratch\flitch-probe\.env"
cg_key = os.environ.get("CG_DEMO_KEY", "").strip() or os.environ.get("COINGECKO_API_KEY", "").strip()
if not cg_key and os.path.exists(EXT_ENV):
    with open(EXT_ENV, "r", encoding="utf-8") as f:
        for line in f:
            if line.startswith("CG_DEMO_KEY="):
                cg_key = line.split("=", 1)[1].strip()
assert cg_key, "CoinGecko API key missing"

USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
PHASE2_TX = "BuP1vYw8PKWF3jEypFSUeem2hTtuvRsUAd9MS2trebKpsPgSuN5RTCwEiwNg7dBzWXuxjPjNx8o9eVkBDnoWWwk"
SPONSOR_PUBKEY = "EjvBstHpyYuafj1CfWztrVFCbbhhhKDyaqqNjWx3YzLT"
PHASE2_BLOB = '{"project":"FLITCH","asset":"NVDAx","mint_mainnet":"Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh","coingecko_price_usd":128.6410392683,"source":"pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens","timestamp":"2026-12-13T09:42:59.516Z"}'

FIXTURE_MINTS = [
    ("NVDA", "NVDAx", "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh", 8),
    ("NVDA", "NVDAon", "gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo", 9),
    ("NVDA", "NVDA(BP)", "NVDAVuiB7hwd3m5Wa1JuHNovPaPG6BH1QNztbKFxNjv", 9),
    ("NVDA", "NVDA(Sec)", "6yqHep7MGiy3tTkQv54BkjiATGdVszWZCp36j1VPCsF3", 9),
    ("TSLA", "TSLAx", "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB", 8),
    ("TSLA", "TSLAon", "KeGv7bsfR4MheC1CkmnAVceoApjrkvBhHYjWb67ondo", 9),
    ("TSLA", "TSLA(BP)", "TSLAqBbv4CNCnzWFeB7LmydAyEiNMJtve7DYKLpdK4S", 9),
    ("TSLA", "TSLA(Sec)", "HMgreFGFGZswE8L2zF2hNeWaSunwFAV93gWiTB9tjFUv", 9),
    ("Gold", "PAXG", "5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW", 6),
    ("Gold", "XAUt0", "AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P", 6),
    ("Gold", "VNXAU", "9TPL8droGJ7jThsq4momaoz6uhTcvX2SeMqipoPmNa8R", 9),
    ("Gold", "XAUM", "5aLhp9VnUEKcsdtkfsf2DUgpJfomx7GmYVny24dHUZoB", 9),
    ("Gold", "DGLD", "dg1dmo6NZNagkwB6EAfUeaco6CFXFLRhb1KCrsqXTVz", 9),
    ("Gold", "JPGC", "JPGCPKWfGCEMRraSKhsCcn1qvs7qVaLjmq6ihveXn62", 9),
]

def http_req(url, headers=None, method="GET", data=None, timeout=20):
    hdrs = {"Accept": "application/json", "User-Agent": "SolanaRwaComposerProbe/1.0"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs, method=method, data=data)
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            ms = round((time.perf_counter() - t0) * 1000, 1)
            body = resp.read().decode("utf-8", errors="replace")
            rh = {k.lower(): v for k, v in resp.headers.items()
                  if any(x in k.lower() for x in ["rate", "limit", "retry", "remaining", "reset"])}
            return resp.status, ms, rh, json.loads(body)
    except urllib.error.HTTPError as e:
        ms = round((time.perf_counter() - t0) * 1000, 1)
        body = e.read().decode("utf-8", errors="replace")
        rh = {k.lower(): v for k, v in e.headers.items()
              if any(x in k.lower() for x in ["rate", "limit", "retry", "remaining", "reset"])} if e.headers else {}
        try:
            parsed = json.loads(body)
        except Exception:
            parsed = body[:500]
        return e.code, ms, rh, parsed
    except Exception as e:
        ms = round((time.perf_counter() - t0) * 1000, 1)
        return -1, ms, {}, str(e)

def rpc_call(url, method, params):
    payload = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode("utf-8")
    _, _, _, data = http_req(url, headers={"Content-Type": "application/json"}, method="POST", data=payload)
    return data

# --- STEP 0 VERIFICATION ---
tx_resp = rpc_call("https://api.devnet.solana.com", "getTransaction", [PHASE2_TX, {"encoding": "jsonParsed", "maxSupportedTransactionVersion": 0}])
bal_resp = rpc_call("https://api.devnet.solana.com", "getBalance", [SPONSOR_PUBKEY])
local_sha256 = hashlib.sha256(PHASE2_BLOB.encode("utf-8")).hexdigest()

tx_result = tx_resp.get("result") or {}
ixs = tx_result.get("transaction", {}).get("message", {}).get("instructions", [])
parsed_ixs = []
memo_text = None
transfer_amount = None
dest_ata = None
for ix in ixs:
    prog = ix.get("program") or ix.get("programId")
    parsed = ix.get("parsed")
    if isinstance(parsed, dict):
        itype = parsed.get("type")
        info = parsed.get("info", {})
        parsed_ixs.append({"program": prog, "type": itype})
        if itype == "transfer":
            transfer_amount = info.get("amount")
            dest_ata = info.get("destination")
    else:
        parsed_ixs.append({"program": prog, "type": "raw/memo"})
        if prog == "spl-memo" or ix.get("programId") == "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr":
            memo_text = parsed if isinstance(parsed, str) else ix.get("data")
# Also check logMessages for memo text if needed
if not memo_text:
    for lm in tx_result.get("meta", {}).get("logMessages", []):
        if "Memo (len" in lm:
            memo_text = lm

step0 = {
    "tx_signature": PHASE2_TX,
    "instruction_count": len(ixs),
    "instructions": parsed_ixs,
    "judge_ata_created_in_same_tx": any(x.get("program") == "spl-associated-token-account" for x in parsed_ixs),
    "raw_transfer_amount": transfer_amount,
    "destination_token_account": dest_ata,
    "memo_text": memo_text,
    "local_sha256_hex": local_sha256,
    "sha256_matches_memo": (local_sha256 in str(memo_text)),
    "sponsor_devnet_sol_balance": (bal_resp.get("result", {}).get("value", 0) / 1e9),
}
with open(os.path.join(FIXTURES_DIR, "step0_verification.json"), "w", encoding="utf-8") as f:
    json.dump(step0, f, indent=2)
print("STEP0:", json.dumps(step0))

# --- STEP 1: COINGECKO ---
probe_utc = datetime.now(timezone.utc).isoformat()
CG_BASE = "https://pro-api.coingecko.com/api/v3"
CG_HDR = {"x-cg-pro-api-key": cg_key}

cg_statuses = {}
for label, path in [
    ("rwas_markets", "/rwas/markets"),
    ("rwas_nvidia", "/rwas/nvidia?tokens=true"),
    ("rwas_tesla", "/rwas/tesla?tokens=true"),
    ("rwas_gold", "/rwas/gold?tokens=true"),
]:
    time.sleep(0.4)
    st, ms, _, data = http_req(CG_BASE + path, headers=CG_HDR)
    cg_statuses[label] = {"status": st, "ms": ms}
    with open(os.path.join(FIXTURES_DIR, f"cg_{label}.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)

# tokens/multi for ALL 14 mints
time.sleep(0.4)
all_mints_csv = ",".join(m[2] for m in FIXTURE_MINTS)
multi_path = f"/onchain/networks/solana/tokens/multi/{all_mints_csv}?include=top_pools&include_composition=true"
st_m, ms_m, _, multi_data = http_req(CG_BASE + multi_path, headers=CG_HDR)
cg_statuses["tokens_multi_14"] = {"status": st_m, "ms": ms_m}
with open(os.path.join(FIXTURES_DIR, "cg_tokens_multi_14.json"), "w", encoding="utf-8") as f:
    json.dump(multi_data, f, indent=2)

# Parse tokens/multi + diff
returned_tokens = {}
pools_by_id = {}
if st_m == 200 and isinstance(multi_data, dict):
    for inc in multi_data.get("included", []):
        if inc.get("type") == "pool":
            pools_by_id[inc.get("id")] = inc
    for item in multi_data.get("data", []):
        addr = item.get("attributes", {}).get("address")
        if addr:
            returned_tokens[addr] = item

# Stock OHLCV with ?limit=500&include_empty_intervals=true
ohlcv_counts = {}
for sym in ["NVDAx", "NVDAon", "NVDA(BP)", "TSLAx", "TSLAon", "TSLA(BP)"]:
    mint = next(m[2] for m in FIXTURE_MINTS if m[1] == sym)
    tok = returned_tokens.get(mint)
    if not tok:
        ohlcv_counts[sym] = {"status": "OMITTED"}
        continue
    tp = tok.get("relationships", {}).get("top_pools", {}).get("data", [])
    if not tp:
        ohlcv_counts[sym] = {"status": "NO_TOP_POOL"}
        continue
    pid = tp[0].get("id", "")
    paddr = pid.split("_", 1)[1] if "_" in pid else pid
    time.sleep(0.4)
    st_o, ms_o, _, odata = http_req(CG_BASE + f"/onchain/networks/solana/pools/{paddr}/ohlcv/hour?limit=500&include_empty_intervals=true", headers=CG_HDR)
    clist = odata.get("data", {}).get("attributes", {}).get("ohlcv_list", []) if st_o == 200 and isinstance(odata, dict) else []
    zero_vol = sum(1 for c in clist if len(c) >= 6 and float(c[5]) == 0.0)
    ohlcv_counts[sym] = {"pool": paddr, "status": st_o, "ms": ms_o, "candles": len(clist), "zero_vol_candles": zero_vol}
    with open(os.path.join(FIXTURES_DIR, f"cg_ohlcv_{sym.replace('(', '').replace(')', '')}.json"), "w", encoding="utf-8") as f:
        json.dump(odata, f, indent=2)

# Fetch exact decimals on mainnet for all 14 mints
decimals_map = {}
for _, sym, mint, fallback_dec in FIXTURE_MINTS:
    tok = returned_tokens.get(mint)
    if tok and tok.get("attributes", {}).get("decimals") is not None:
        decimals_map[mint] = int(tok["attributes"]["decimals"])
    else:
        acc = rpc_call("https://api.mainnet-beta.solana.com", "getAccountInfo", [mint, {"encoding": "jsonParsed"}])
        try:
            decimals_map[mint] = int(acc["result"]["value"]["data"]["parsed"]["info"]["decimals"])
        except Exception:
            decimals_map[mint] = fallback_dec

# --- STEP 1: JUPITER QUOTES (v1/quote + v2/order) ---
wrapper_rows = []
jup_rate_headers_seen = []
jup_statuses_v1 = set()
jup_statuses_v2 = set()
dgld_raw_snippets = {}

for asset, sym, mint, _ in FIXTURE_MINTS:
    tok = returned_tokens.get(mint)
    if not tok:
        wrapper_rows.append({
            "asset": asset, "symbol": sym, "mint": mint,
            "omitted": True, "price_usd": None, "paired_usdc_reserve": "OMITTED",
            "dex_pool_type": "OMITTED", "jup_v1": {}, "jup_v2": {}
        })
        continue

    attr = tok.get("attributes", {})
    px = float(attr["price_usd"]) if attr.get("price_usd") is not None else None
    tp_list = tok.get("relationships", {}).get("top_pools", {}).get("data", [])

    paired_usdc_reserve = "NONE"
    dex_pool_type = "NONE"
    if tp_list:
        first_pool = pools_by_id.get(tp_list[0].get("id"))
        # Also check if any top_pool is paired with USDC
        usdc_pool = None
        for tp in tp_list:
            pobj = pools_by_id.get(tp.get("id"))
            if not pobj:
                continue
            prel = pobj.get("relationships", {})
            bid = prel.get("base_token", {}).get("data", {}).get("id", "")
            qid = prel.get("quote_token", {}).get("data", {}).get("id", "")
            if bid == f"solana_{USDC_MINT}" or qid == f"solana_{USDC_MINT}":
                usdc_pool = pobj
                break
        target_pool = usdc_pool or first_pool
        if target_pool:
            pa = target_pool.get("attributes", {})
            prel = target_pool.get("relationships", {})
            dex_id = prel.get("dex", {}).get("data", {}).get("id", "unknown")
            bid = prel.get("base_token", {}).get("data", {}).get("id", "")
            qid = prel.get("quote_token", {}).get("data", {}).get("id", "")
            dex_pool_type = f"{dex_id} ({pa.get('name', '')})"
            if qid == f"solana_{USDC_MINT}":
                paired_usdc_reserve = pa.get("quote_token_liquidity_usd")
            elif bid == f"solana_{USDC_MINT}":
                paired_usdc_reserve = pa.get("base_token_liquidity_usd")
            else:
                qsym = qid.split("_", 1)[1][:6] if "_" in qid else qid
                paired_usdc_reserve = f"non-USDC quote ({pa.get('name', qsym)})"

    dec = decimals_map[mint]
    v1_res = {}
    v2_res = {}
    for usd in [500, 5000, 20000]:
        if px is None or px <= 0:
            v1_res[str(usd)] = {"status": "NO_PRICE"}
            v2_res[str(usd)] = {"status": "NO_PRICE"}
            continue
        raw_amt = int(round((usd / px) * (10 ** dec)))
        # v1/quote
        time.sleep(1.1)
        u1 = f"https://api.jup.ag/swap/v1/quote?inputMint={mint}&outputMint={USDC_MINT}&amount={raw_amt}&slippageBps=100&maxAccounts=64"
        st1, ms1, rh1, d1 = http_req(u1)
        jup_statuses_v1.add(st1)
        if rh1:
            jup_rate_headers_seen.append(rh1)
        if st1 == 200 and isinstance(d1, dict):
            v1_res[str(usd)] = {
                "status": st1,
                "out_usd": round(int(d1.get("outAmount", 0)) / 1e6, 2),
                "priceImpactPct": d1.get("priceImpactPct"),
                "routes": [r.get("swapInfo", {}).get("label") for r in d1.get("routePlan", [])],
            }
        else:
            v1_res[str(usd)] = {"status": st1, "error": d1}

        # v2/order (no taker)
        time.sleep(1.1)
        u2 = f"https://api.jup.ag/swap/v2/order?inputMint={mint}&outputMint={USDC_MINT}&amount={raw_amt}"
        st2, ms2, rh2, d2 = http_req(u2)
        jup_statuses_v2.add(st2)
        if rh2:
            jup_rate_headers_seen.append(rh2)
        if st2 == 200 and isinstance(d2, dict):
            v2_res[str(usd)] = {
                "status": st2,
                "out_usd": round(int(d2.get("outAmount", 0)) / 1e6, 2) if d2.get("outAmount") else None,
                "priceImpactPct": d2.get("priceImpactPct"),
                "errorCode": d2.get("errorCode"),
                "errorMessage": d2.get("errorMessage"),
                "router": d2.get("router"),
            }
        else:
            v2_res[str(usd)] = {"status": st2, "error": d2}

        if sym == "DGLD" and usd == 500:
            dgld_raw_snippets = {"v1_quote_500": d1, "v2_order_500": d2}

    wrapper_rows.append({
        "asset": asset, "symbol": sym, "mint": mint, "decimals": dec,
        "omitted": False, "price_usd": px,
        "paired_usdc_reserve": paired_usdc_reserve,
        "dex_pool_type": dex_pool_type,
        "jup_v1": v1_res, "jup_v2": v2_res,
    })

summary = {
    "probe_utc": probe_utc,
    "cg_base_url": CG_BASE,
    "cg_statuses": cg_statuses,
    "ohlcv_counts": ohlcv_counts,
    "jup_v1_statuses": sorted(list(jup_statuses_v1)),
    "jup_v2_statuses": sorted(list(jup_statuses_v2)),
    "jup_rate_headers_sample": jup_rate_headers_seen[:3],
    "dgld_raw_snippets": dgld_raw_snippets,
    "wrappers": wrapper_rows,
}
with open(os.path.join(FIXTURES_DIR, "step1_probe_summary.json"), "w", encoding="utf-8") as f:
    json.dump(summary, f, indent=2)
print("STEP1_DONE")
