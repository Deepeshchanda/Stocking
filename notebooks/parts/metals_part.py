# %%
# ---- Gold & Silver ETFs, with the international prices that drive them -------------------

METAL_ETFS = [
    ("TATAGOLD", "Tata Gold ETF", "Gold", True),
    ("TATSILV", "Tata Silver ETF", "Silver", True),
    ("GOLDBEES", "Nippon India ETF Gold BeES", "Gold", False),
    ("HDFCGOLD", "HDFC Gold ETF", "Gold", False),
    ("GOLD1", "Kotak Gold ETF", "Gold", False),
    ("SILVERBEES", "Nippon India Silver ETF", "Silver", False),
    ("HDFCSILVER", "HDFC Silver ETF", "Silver", False),
    ("SILVERIETF", "ICICI Prudential Silver ETF", "Silver", False),
]
DRIVERS = [("GC=F", "Gold (COMEX, $/oz)"), ("SI=F", "Silver (COMEX, $/oz)"), ("INR=X", "USD/INR")]


def metal_etf(sym, name, metal, tata):
    df = add_indicators(fetch_history(f"{sym}.NS"))
    ev = evaluate(df)
    x = df.iloc[-1]
    lv = trade_levels(df, ev, "long")
    return {
        "symbol": sym, "name": name, "metal": metal, "tata": tata,
        "close": round(float(x["close"]), 2), "change_pct": round(pct(x["close"], df["close"].iloc[-2]), 2),
        "ret_1w": round(ev["ret_1w"], 2), "ret_1m": round(ev["ret_1m"], 2), "ret_3m": round(ev["ret_3m"], 2),
        "ret_1y": round(ret(df, min(len(df) - 1, 250)), 2),
        "high_52w": round(float(x["hi52"]), 2) if pd.notna(x["hi52"]) else None,
        "low_52w": round(float(x["lo52"]), 2) if pd.notna(x["lo52"]) else None,
        "pct_from_high": round(pct(x["close"], x["hi52"]), 2) if pd.notna(x["hi52"]) else None,
        "rsi": round(float(x["rsi"]), 1), "vol_ratio": round(float(ev["vol_ratio"]), 2) if pd.notna(ev["vol_ratio"]) else None,
        "bias": ev["bias"], "score": int(ev["net"]),
        "why": [r[3] for r in sorted(ev["reasons"], key=lambda r: -r[2]) if r[0] == "bull"][:6],
        "risks": [r[3] for r in sorted(ev["reasons"], key=lambda r: -r[2]) if r[0] == "bear"][:5],
        "stretched": "; ".join(ev["extended"]),
        "patterns": [p["why"] for p in ev["chart"]][:4],
        "entry": lv["entry"], "entry_style": lv["entry_style"], "stop": lv["stop"],
        "target1": lv["target1"], "target2": lv["target2"],
    }


def driver(ticker, name):
    df = fetch_history(ticker)
    c = df["close"]
    return {
        "ticker": ticker, "name": name, "close": round(float(c.iloc[-1]), 4),
        "change_pct": round(pct(c.iloc[-1], c.iloc[-2]), 2),
        "ret_1w": round(pct(c.iloc[-1], c.iloc[-6]), 2), "ret_1m": round(pct(c.iloc[-1], c.iloc[-22]), 2),
        "as_of": df.index[-1].date().isoformat(),
    }


ETFS, DRIVER_ROWS = [], []
for sym, name, metal, tata in METAL_ETFS:
    try:
        ETFS.append(metal_etf(sym, name, metal, tata))
    except Exception as exc:  # noqa: BLE001
        log(f"ETF {sym} skipped: {str(exc)[:100]}")
for ticker, name in DRIVERS:
    try:
        DRIVER_ROWS.append(driver(ticker, name))
    except Exception as exc:  # noqa: BLE001
        log(f"Driver {ticker} skipped: {str(exc)[:100]}")
by_ticker = {d["ticker"]: d for d in DRIVER_ROWS}
GOLD_INR_10G = None
if "GC=F" in by_ticker and "INR=X" in by_ticker:
    # Troy ounce = 31.1035 g. International price converted to rupees, before Indian import duty and GST.
    GOLD_INR_10G = round(by_ticker["GC=F"]["close"] * by_ticker["INR=X"]["close"] / 31.1035 * 10, 0)
METAL_NEWS = (parse_rss("https://news.google.com/rss/search?q=gold+price+India+when:2d&hl=en-IN&gl=IN&ceid=IN:en", "metal", "Gold", 6)
              + parse_rss("https://news.google.com/rss/search?q=silver+price+India+when:2d&hl=en-IN&gl=IN&ceid=IN:en", "metal", "Silver", 6))
log(f"Metals: {len(ETFS)} ETFs, {len(DRIVER_ROWS)} drivers, {len(METAL_NEWS)} headlines")

# %%
# ---- Write metals.json and the metal_etfs table ------------------------------------------
report_dir = "/lakehouse/default/Files/reports"
os.makedirs(report_dir, exist_ok=True)
to_table(pd.DataFrame([{**{k: v for k, v in e.items() if not isinstance(v, list)},
                        "why": " | ".join(e["why"]), "risks": " | ".join(e["risks"]), "run_date": RUN_DATE} for e in ETFS]),
         "metal_etfs")
refresh_sql_endpoint()
with open(f"{report_dir}/metals.json", "w", encoding="utf-8") as fh:
    json.dump(clean_json({"generated_at": RUN_TS.isoformat(), "etfs": ETFS, "drivers": DRIVER_ROWS,
                          "gold_inr_10g": GOLD_INR_10G, "news": METAL_NEWS, "log": LOG[-20:]}),
              fh, default=str, indent=1, allow_nan=False)
log(f"metals.json written ({round(time.time() - STARTED, 1)}s)")
