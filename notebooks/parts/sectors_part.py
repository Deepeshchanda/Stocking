# %%
# ---- Sector outlook (NSE sector indices + their official constituents) ------------------
# Only indices with a full year of daily data are used. Breadth comes from each index's
# official NSE constituent list, priced here so this notebook does not wait for the main scan.

SECTOR_INDICES = [
    ("^CNXIT", "IT", "ind_niftyitlist.csv"),
    ("^NSEBANK", "Banking", "ind_niftybanklist.csv"),
    ("NIFTY_FIN_SERVICE.NS", "Financial services", "ind_niftyfinancelist.csv"),
    ("^CNXPSUBANK", "PSU banks", "ind_niftypsubanklist.csv"),
    ("^CNXAUTO", "Auto", "ind_niftyautolist.csv"),
    ("^CNXPHARMA", "Pharma", "ind_niftypharmalist.csv"),
    ("^CNXFMCG", "FMCG", "ind_niftyfmcglist.csv"),
    ("^CNXMETAL", "Metals", "ind_niftymetallist.csv"),
    ("^CNXREALTY", "Realty", "ind_niftyrealtylist.csv"),
    ("^CNXENERGY", "Energy", "ind_niftyenergylist.csv"),
    ("^CNXINFRA", "Infrastructure", "ind_niftyinfralist.csv"),
    ("^CNXPSE", "PSU (PSE)", "ind_niftypselist.csv"),
    ("^CNXCONSUM", "Consumption", "ind_niftyconsumptionlist.csv"),
    ("^CNXMNC", "MNC", "ind_niftymnclist.csv"),
]

NIFTY = add_indicators(fetch_history("^NSEI"))
NIFTY_3M, NIFTY_1M, NIFTY_1W = ret(NIFTY, 63), ret(NIFTY, 21), ret(NIFTY, 5)


def index_members(file):
    try:
        text = http_get(f"https://archives.nseindia.com/content/indices/{file}", timeout=15, tries=2).text
        df = pd.read_csv(io.StringIO(text))
        df.columns = [c.strip() for c in df.columns]
        return [str(v).strip() for v in df["Symbol"]]
    except Exception as exc:  # noqa: BLE001
        log(f"Constituents failed ({file}): {str(exc)[:80]}")
        return []


MEMBERS = {name: index_members(file) for _, name, file in SECTOR_INDICES}
ALL_MEMBERS = sorted({m for ms in MEMBERS.values() for m in ms})


def member_snapshot(sym):
    """Today's change and position vs the 20-day average for one constituent."""
    try:
        df = fetch_history(yahoo_symbol(sym), "6mo")
        c = df["close"]
        return sym, {"change_pct": float(pct(c.iloc[-1], c.iloc[-2])), "above20": bool(c.iloc[-1] > c.rolling(20).mean().iloc[-1])}
    except Exception:  # noqa: BLE001
        return sym, None


with ThreadPoolExecutor(max_workers=8) as pool:
    SNAP = {sym: snap for sym, snap in pool.map(member_snapshot, ALL_MEMBERS) if snap}
log(f"Constituents priced: {len(SNAP)} of {len(ALL_MEMBERS)}")


def sector_outlook(ticker, name):
    df = add_indicators(fetch_history(ticker))
    ev = evaluate(df, NIFTY_3M)
    x = df.iloc[-1]
    change = pct(x["close"], df["close"].iloc[-2])
    members = MEMBERS.get(name, [])
    measured = {m: SNAP[m] for m in members if m in SNAP}
    n = len(measured)
    up_today = sum(1 for v in measured.values() if v["change_pct"] > 0)
    above20 = sum(1 for v in measured.values() if v["above20"])
    above20_pct = above20 / n * 100 if n else None
    rs_1m = ev["ret_1m"] - NIFTY_1M if pd.notna(ev["ret_1m"]) and pd.notna(NIFTY_1M) else None
    rs_1w = ev["ret_1w"] - NIFTY_1W if pd.notna(ev["ret_1w"]) and pd.notna(NIFTY_1W) else None

    score = ev["net"]
    why = [r[3] for r in sorted(ev["reasons"], key=lambda r: -r[2]) if r[0] == "bull"][:5]
    risks = [r[3] for r in sorted(ev["reasons"], key=lambda r: -r[2]) if r[0] == "bear"][:4]
    if rs_1m is not None:
        if rs_1m > 2:
            score += 2
            why.insert(0, f"Beat the Nifty by {rs_1m:.1f} pts over the last month")
        elif rs_1m < -2:
            score -= 2
            risks.insert(0, f"Lagged the Nifty by {abs(rs_1m):.1f} pts over the last month")
    if n:
        breadth_line = f"{above20} of {n} members are above their 20-day average; {up_today} of {n} rose today"
        if above20_pct >= 65:
            score += 2
            why.insert(0, breadth_line + " (broad participation)")
        elif above20_pct <= 35:
            score -= 2
            risks.insert(0, breadth_line + " (narrow participation)")
        else:
            why.append(breadth_line)
    if ev["extended"]:
        risks.insert(0, "Already stretched: " + "; ".join(ev["extended"]))
    outlook = ("Strong setup" if score >= 8 else "Building strength" if score >= 4
               else "Under pressure" if score <= -4 else "Mixed")
    if outlook in ("Strong setup", "Building strength") and ev["extended"]:
        outlook += " (stretched)"
    ranked = sorted(measured.items(), key=lambda kv: kv[1]["change_pct"], reverse=True)
    leaders = [{"symbol": s, "change_pct": round(v["change_pct"], 2)} for s, v in ranked[:3]]
    laggards = [{"symbol": s, "change_pct": round(v["change_pct"], 2)} for s, v in ranked[-2:][::-1]] if n > 3 else []
    headlines = parse_rss(
        f"https://news.google.com/rss/search?q={quote(f'Nifty {name} stocks when:3d')}&hl=en-IN&gl=IN&ceid=IN:en",
        "sector", name, 3,
    )
    return {
        "name": name, "index": ticker, "close": round(float(x["close"]), 2), "change_pct": round(change, 2),
        "ret_1w": round(ev["ret_1w"], 2), "ret_1m": round(ev["ret_1m"], 2), "ret_3m": round(ev["ret_3m"], 2),
        "rs_1w": round(rs_1w, 2) if rs_1w is not None else None, "rs_1m": round(rs_1m, 2) if rs_1m is not None else None,
        "rsi": round(float(x["rsi"]), 1), "adx": round(float(x["adx"]), 1), "bias": ev["bias"],
        "score": int(score), "outlook": outlook,
        "members": len(members), "measured": n, "up_today": up_today, "above_20dma": above20,
        "member_symbols": members,
        "why": why[:6], "risks": risks[:5], "leaders": leaders, "laggards": laggards,
        "patterns": [p["why"] for p in ev["chart"]][:4],
        "headlines": [{"title": h["title"], "source": h["source"], "link": h["link"], "published": h["published"]} for h in headlines],
    }


SECTORS = []
for ticker, name, _ in SECTOR_INDICES:
    try:
        SECTORS.append(sector_outlook(ticker, name))
    except Exception as exc:  # noqa: BLE001
        log(f"Sector {name} skipped: {str(exc)[:100]}")
SECTORS.sort(key=lambda r: r["score"], reverse=True)
log(f"Sectors: {len(SECTORS)} analysed; top: {[s['name'] for s in SECTORS[:3]]}")

# %%
# ---- Write sectors.json and the sector_outlook table ------------------------------------
report_dir = "/lakehouse/default/Files/reports"
os.makedirs(report_dir, exist_ok=True)
flat = pd.DataFrame([{**{k: v for k, v in s.items() if not isinstance(v, list)},
                      "why": " | ".join(s["why"]), "risks": " | ".join(s["risks"]), "run_date": RUN_DATE} for s in SECTORS])
to_table(flat, "sector_outlook")
refresh_sql_endpoint()
with open(f"{report_dir}/sectors.json", "w", encoding="utf-8") as fh:
    json.dump(clean_json({"generated_at": RUN_TS.isoformat(), "sectors": SECTORS, "log": LOG[-20:]}),
              fh, default=str, indent=1, allow_nan=False)
log(f"sectors.json written ({round(time.time() - STARTED, 1)}s)")
