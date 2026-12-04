# %%
# ---- Stock lookup universe: every NSE stock and ETF, plus BSE-only stocks ------------------


def load_nifty500():
    text = http_get("https://archives.nseindia.com/content/indices/ind_nifty500list.csv").text
    df = pd.read_csv(io.StringIO(text))
    df.columns = [c.strip() for c in df.columns]
    return {r["Symbol"].strip(): {"name": r["Company Name"].strip(), "industry": r["Industry"].strip()}
            for _, r in df.iterrows()}


def load_etfs():
    """Every ETF listed on NSE (official list): name, what it tracks, and the asset class."""
    text = http_get("https://nsearchives.nseindia.com/content/equities/eq_etfseclist.csv").text
    df = pd.read_csv(io.StringIO(text), dtype=str).fillna("")
    df.columns = [c.strip() for c in df.columns]
    out = {}
    for _, r in df.iterrows():
        sym = r["Symbol"].strip()
        tracks = (r.get("Underlying Key") or r.get("Underlying Asset") or "").strip()
        if not sym:
            continue
        out[sym] = {"name": f"{tracks} ETF" if tracks else f"{sym} ETF",
                    "industry": f"ETF · {(r.get('ETF Underlying') or '').strip().title() or 'Other'}",
                    "aliases": f"{r.get('Underlying Asset', '').strip()} {r.get('SecurityName', '').strip()}"}
    return out


try:
    NIFTY500 = load_nifty500()
except Exception as exc:  # noqa: BLE001
    NIFTY500 = {}
    log(f"Nifty 500 list unavailable, using F&O + Nifty 50 only: {str(exc)[:100]}")
try:
    ETFS = load_etfs()
except Exception as exc:  # noqa: BLE001
    ETFS = {}
    log(f"NSE ETF list unavailable: {str(exc)[:100]}")


NSE_ISINS = set()


def load_all_nse():
    """Every equity listed on NSE (official EQUITY_L list, series EQ / BE / BZ)."""
    text = http_get("https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv").text
    df = pd.read_csv(io.StringIO(text), dtype=str).fillna("")
    df.columns = [c.strip() for c in df.columns]
    out = {}
    for _, r in df.iterrows():
        if r["SYMBOL"].strip() and r["SERIES"].strip() in ("EQ", "BE", "BZ"):
            out[r["SYMBOL"].strip()] = {"name": r["NAME OF COMPANY"].strip(), "industry": ""}
            NSE_ISINS.add(r.get("ISIN NUMBER", "").strip())
    return out


def num_or_none(value):
    try:
        f = float(str(value).strip())
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or f <= 0 else round(f, 2)


def load_bse_only():
    """Companies traded on BSE but not listed on NSE, from BSE's public daily price file (bhavcopy).

    A company counts as BSE-only when its ISIN is not on NSE's equity or ETF list. Its id is the
    Yahoo BSE ticker, e.g. NSE.BO for National Stock Exchange of India (listed on BSE only).
    """
    for back in range(0, 8):
        day = (RUN_TS - dt.timedelta(days=back)).date()
        if day.weekday() >= 5:
            continue
        url = f"https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_{day:%Y%m%d}_F_0000.CSV"
        try:
            text = http_get(url, timeout=30, tries=1).text
            # BSE answers with a web page when the day's file isn't published; only accept the real CSV.
            if not text.lstrip().startswith("TradDt"):
                log(f"BSE bhavcopy {day}: not a price file yet ({text.lstrip()[:40]!r})")
                continue
            df = pd.read_csv(io.StringIO(text), dtype=str).fillna("")
        except Exception as exc:  # noqa: BLE001  (not published yet for today, or a holiday)
            log(f"BSE bhavcopy {day}: {str(exc)[:80]}")
            continue
        df = df[df["FinInstrmTp"].str.strip() == "STK"]
        out = {}
        for _, r in df.iterrows():
            isin, tick = r["ISIN"].strip(), r["TckrSymb"].strip().upper()
            if not tick or isin in NSE_ISINS or not re.fullmatch(r"[A-Z0-9&-]{1,20}", tick):
                continue
            close, prev_close = num_or_none(r.get("ClsPric")), num_or_none(r.get("PrvsClsgPric"))
            out[f"{tick}.BO"] = {"name": r["FinInstrmNm"].strip() or tick, "industry": "", "exchange": "BSE",
                                 "display": tick, "bse_code": r["FinInstrmId"].strip(), "aliases": r["FinInstrmId"].strip(),
                                 # Last close from the price file, shown when Yahoo has no history for the stock.
                                 "close": close, "close_date": day.isoformat(),
                                 "change_pct": round((close - prev_close) / prev_close * 100, 2) if close and prev_close else None}
        log(f"BSE bhavcopy {day}: {len(df)} stocks, {len(out)} not listed on NSE")
        return out
    log("BSE bhavcopy not available for the last week; BSE-only stocks skipped")
    return {}


try:
    ALL_NSE = load_all_nse()
except Exception as exc:  # noqa: BLE001
    ALL_NSE = {}
    log(f"NSE equity list unavailable: {str(exc)[:100]}")
try:
    etf_text = http_get("https://nsearchives.nseindia.com/content/equities/eq_etfseclist.csv").text
    etf_df = pd.read_csv(io.StringIO(etf_text), dtype=str).fillna("")
    NSE_ISINS |= {v.strip() for v in etf_df.get("ISINNumber", pd.Series(dtype=str))}
except Exception:  # noqa: BLE001
    pass
try:
    BSE_ONLY = load_bse_only()
except Exception as exc:  # noqa: BLE001
    BSE_ONLY = {}
    log(f"BSE list unavailable: {str(exc)[:100]}")
LOOKUP = sorted(set(UNIVERSE) | set(NIFTY500) | set(ETFS) | set(ALL_NSE) | set(BSE_ONLY))
# The lookup is split across LOOKUP_SHARDS notebooks that run at the same time; this one takes every
# LOOKUP_SHARDS-th symbol (interleaved, so each part gets a similar mix of large and small stocks).
MY_SYMBOLS = [s for i, s in enumerate(LOOKUP) if i % LOOKUP_SHARDS == LOOKUP_SHARD - 1]
NIFTY = add_indicators(fetch_history("^NSEI"))
NIFTY_3M = ret(NIFTY, 63)
NIFTY_BIAS = evaluate(NIFTY)["bias"]
# New listings (from 5 sessions) are kept and get a simpler "new listing" read below.
PRICES, FAILED = fetch_many(MY_SYMBOLS, min_sessions=5, workers=12)
FIRST_FAILED = len(FAILED)


def retry_prices(sym):
    """Second try for a symbol that failed: most failures are rate limits or timeouts (the same symbol
    loads moments later). BSE-only stocks are also tried by their BSE code (e.g. 539337.BO), which Yahoo
    uses for some companies. Listings with 2-4 sessions are accepted here as new listings."""
    tickers = [yahoo_symbol(sym)]
    code = (BSE_ONLY.get(sym) or {}).get("bse_code")
    if code:
        tickers.append(f"{code}.BO")
    last = ""
    for ticker in tickers:
        try:
            return sym, fetch_history(ticker, min_sessions=2), None
        except Exception as exc:  # noqa: BLE001
            last = str(exc)[:200]
    return sym, None, last


if FAILED:
    time.sleep(5)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for sym, df, err in pool.map(retry_prices, list(FAILED)):
            if df is not None:
                PRICES[sym] = df
                FAILED.pop(sym, None)
            else:
                FAILED[sym] = err
log(f"Lookup part {LOOKUP_SHARD}/{LOOKUP_SHARDS}: {len(MY_SYMBOLS)} of {len(LOOKUP)} symbols "
    f"({len(BSE_ONLY)} BSE-only in total), prices ok {len(PRICES)}, failed {FIRST_FAILED} then {len(FAILED)} "
    f"after retry; Nifty {NIFTY_BIAS}")


def info_of(sym):
    meta = NIFTY500.get(sym) or NIFTY50.get(sym) or ETFS.get(sym) or ALL_NSE.get(sym) or BSE_ONLY.get(sym)
    if meta:
        return meta
    return {"name": (FNO_STOCKS.get(sym) or {}).get("name", sym), "industry": ""}

# %%
# ---- Quarterly results (Yahoo Finance fundamentals, cached for 20 hours) --------------------

STOCK_DIR = "/lakehouse/default/Files/reports/stocks"
os.makedirs(STOCK_DIR, exist_ok=True)
# One cache file per part, so parts running at the same time never overwrite each other.
FUND_CACHE_PATH = f"{STOCK_DIR}/_fundamentals_{LOOKUP_SHARD}.json"
FUND_SHARED_PATH = f"{STOCK_DIR}/_fundamentals.json"  # cache from the single-notebook version, used as a seed
FUND_TYPES = {"quarterlyTotalRevenue": "revenue", "quarterlyOperatingIncome": "operating_profit",
              "quarterlyNetIncome": "net_profit", "quarterlyDilutedEPS": "eps", "quarterlyEBITDA": "ebitda"}


def fetch_quarterly(sym):
    p2 = int(time.time())
    p1 = p2 - 3 * 365 * 86400
    ticker = quote(yahoo_symbol(sym))
    url = (f"https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/{ticker}"
           f"?symbol={ticker}&type={','.join(FUND_TYPES)}&period1={p1}&period2={p2}")
    data = http_get(url, timeout=15, tries=2).json()
    quarters = {}
    for res in (data.get("timeseries") or {}).get("result") or []:
        key = ((res.get("meta") or {}).get("type") or [None])[0]
        if key not in FUND_TYPES:
            continue
        for point in res.get(key) or []:
            raw = ((point or {}).get("reportedValue") or {}).get("raw")
            if raw is None or not point.get("asOfDate"):
                continue
            quarters.setdefault(point["asOfDate"], {})[FUND_TYPES[key]] = float(raw)
    return [{"quarter_end": d, **v} for d, v in sorted(quarters.items())][-8:]


FUND, MINE = {}, set(MY_SYMBOLS)
for path in (FUND_SHARED_PATH, FUND_CACHE_PATH):  # the part's own cache wins over the old shared one
    try:
        with open(path, encoding="utf-8") as fh:
            FUND.update({k: v for k, v in json.load(fh).items() if k in MINE})
    except Exception:  # noqa: BLE001
        pass
fresh_after = (RUN_TS - dt.timedelta(hours=20)).isoformat()
todo = [s for s in PRICES if s not in ETFS and (FUND.get(s) or {}).get("fetched_at", "") < fresh_after]


def fetch_fund(sym):
    try:
        return sym, fetch_quarterly(sym), None
    except Exception as exc:  # noqa: BLE001
        return sym, None, str(exc)[:120]


fund_failed = 0
with ThreadPoolExecutor(max_workers=6) as pool:
    for sym, quarters, err in pool.map(fetch_fund, todo):
        if quarters is None:
            fund_failed += 1
        else:
            FUND[sym] = {"fetched_at": RUN_TS.isoformat(), "quarters": quarters}
with open(FUND_CACHE_PATH, "w", encoding="utf-8") as fh:
    json.dump(clean_json(FUND), fh, default=str, allow_nan=False)
log(f"Quarterly results: refreshed {len(todo) - fund_failed}, failed {fund_failed}, cached {len(FUND)}")


def crore(value):
    return None if value is None else round(value / 1e7, 1)


def fiscal_label(quarter_end):
    d = dt.date.fromisoformat(quarter_end)
    q = {6: 1, 9: 2, 12: 3, 3: 4}.get(d.month)
    fy = d.year + 1 if d.month >= 4 else d.year
    return f"{d.strftime('%b %Y')} quarter" + (f" (Q{q} FY{fy % 100:02d})" if q else "")


def nearest(quarters, target, tolerance=25):
    match = None
    for q in quarters:
        if abs((dt.date.fromisoformat(q["quarter_end"]) - target).days) <= tolerance:
            match = q
    return match


def growth(now, before):
    if now is None or before is None or before == 0:
        return None
    return (now - before) / abs(before) * 100


def results_view(quarters):
    """Positive / Mixed / Negative read of the latest quarter, from the reported numbers only."""
    if not quarters:
        return {"sentiment": "No data", "score": 0, "latest_quarter": None, "quarters": [],
                "points": ["Quarterly results are not available from the free data source for this stock."]}
    last = quarters[-1]
    end = dt.date.fromisoformat(last["quarter_end"])
    yoy = nearest(quarters[:-1], end - dt.timedelta(days=365))
    qoq = nearest(quarters[:-1], end - dt.timedelta(days=91))
    score, points = 0, []

    def judge(label, key, base, versus, big, weight_big, weight_small):
        nonlocal score
        g = growth(last.get(key), (base or {}).get(key))
        if g is None:
            return
        score += (weight_big if g >= big else weight_small if g > 0 else -weight_big if g <= -big else -weight_small if g < 0 else 0)
        points.append(f"{label} {'up' if g >= 0 else 'down'} {abs(g):.0f}% vs {versus} "
                      f"(₹{crore(last[key]):,} cr vs ₹{crore(base[key]):,} cr)")

    has = lambda q: bool(q) and q.get("revenue") is not None and q.get("net_profit") is not None  # noqa: E731
    if has(yoy):
        judge("Revenue", "revenue", yoy, "the same quarter last year", 10, 2, 1)
        judge("Net profit", "net_profit", yoy, "the same quarter last year", 10, 2, 1)
        judge("Revenue", "revenue", qoq, "the previous quarter", 5, 1, 0)
        judge("Net profit", "net_profit", qoq, "the previous quarter", 5, 1, 0)
    else:
        # The free source sometimes lacks the year-ago quarter; then the previous quarter carries full weight.
        judge("Revenue", "revenue", qoq, "the previous quarter", 10, 2, 1)
        judge("Net profit", "net_profit", qoq, "the previous quarter", 10, 2, 1)
        if has(qoq):
            points.append("Year-ago figures are not in the free data source, so this compares with the previous quarter")
    base = yoy if has(yoy) else qoq
    if base and last.get("revenue") and base.get("revenue") and last.get("net_profit") is not None and base.get("net_profit") is not None:
        m_now, m_then = last["net_profit"] / last["revenue"] * 100, base["net_profit"] / base["revenue"] * 100
        if m_now - m_then >= 1:
            score += 1
            points.append(f"Net margin improved to {m_now:.1f}% from {m_then:.1f}%")
        elif m_now - m_then <= -1:
            score -= 1
            points.append(f"Net margin slipped to {m_now:.1f}% from {m_then:.1f}%")
    if (last.get("net_profit") or 0) < 0:
        score -= 2
        points.insert(0, f"Reported a net loss of ₹{abs(crore(last['net_profit'])):,} cr")
    if not points:
        sentiment = "Not enough history"
    else:
        sentiment = "Positive" if score >= 3 else "Negative" if score <= -2 else "Mixed"
    rows = []
    for q in quarters[-6:]:
        rev, prof = q.get("revenue"), q.get("net_profit")
        rows.append({"quarter_end": q["quarter_end"], "label": fiscal_label(q["quarter_end"]),
                     "revenue_cr": crore(rev), "operating_profit_cr": crore(q.get("operating_profit")),
                     "net_profit_cr": crore(prof), "ebitda_cr": crore(q.get("ebitda")), "eps": _r(q.get("eps")),
                     "net_margin_pct": _r(prof / rev * 100) if rev and prof is not None else None})
    return {"sentiment": sentiment, "score": score, "latest_quarter": fiscal_label(last["quarter_end"]),
            "quarters": rows, "points": points}

# %%
# ---- Verdict: is it a good time to buy, wait or sell? --------------------------------------


def money(value):
    return f"₹{value:,.2f}"


def momentum_ok(df, ev):
    x = df.iloc[-1]
    return bool(x["close"] > x["sma20"] and x["adx"] > 25 and ev["adx_rising"] and df["supertrend"].iloc[-1] > 0
                and ev["above50"] <= MOMENTUM_MAX_ABOVE_50DMA and x["rsi"] <= MOMENTUM_MAX_RSI and not ev["bear_candle"])


def verdict(df, ev, long_lv, short_lv):
    x = df.iloc[-1]
    c = float(x["close"])
    bias = ev["bias"]
    sma20, lo20, hi20 = float(x["sma20"]), float(x["lo20_prev"]), float(x["hi20_prev"])
    weak_market = " Nifty itself is weak, so keep the position small." if "Bearish" in NIFTY_BIAS else ""
    if "Bullish" in bias:
        if ev["extended"]:
            ran = "; ".join(ev["extended"])
            if momentum_ok(df, ev):
                dip = max(float(x["ema9"]), sma20)
                return {"action": "Hold, buy only on a dip", "tone": "wait",
                        "headline": f"Strong uptrend, but it has already run ({ran}).",
                        "new_buyers": f"Don't chase. A dip toward {money(dip)} (9-EMA / 20-DMA) is the lower-risk entry.",
                        "holders": f"Hold and trail the stop to just under the 20-DMA ({money(sma20 * 0.99)})."}
            return {"action": "Wait for a pullback", "tone": "wait",
                    "headline": f"The trend is up but the stock has run ahead of itself ({ran}).",
                    "new_buyers": f"Wait for a pullback toward the 20-DMA ({money(sma20)}) before buying.",
                    "holders": f"Consider booking part of the profit; keep a stop under {money(sma20 * 0.99)}."}
        if long_lv["reward_risk"] >= MIN_RR:
            up = (long_lv["target1"] / c - 1) * 100
            return {"action": "Buy" if bias == "Strong Bullish" else "Buy (moderate)", "tone": "buy",
                    "headline": f"{bias} setup offering {long_lv['reward_risk']}x reward for the risk.{weak_market}",
                    "new_buyers": (f"{long_lv['entry_style']} {money(long_lv['entry'])}, stop {money(long_lv['stop'])} "
                                   f"(-{long_lv['risk_pct']}%), target {money(long_lv['target1'])} (+{up:.1f}% from now), "
                                   f"then {money(long_lv['target2'])}."),
                    "holders": f"Hold. Exit on a close below {money(long_lv['stop'])}."}
        return {"action": "Watch", "tone": "wait",
                "headline": f"{bias}, but a realistic target gives only {long_lv['reward_risk']}x reward from here.",
                "new_buyers": f"Wait for a dip toward support (S1 {money(ev['s1'])}, 20-DMA {money(sma20)}).",
                "holders": f"Hold with a stop at {money(long_lv['stop'])}."}
    if "Bearish" in bias:
        if ev["crashed"]:
            return {"action": "Avoid, oversold", "tone": "sell",
                    "headline": f"Downtrend, but it has already fallen hard ({'; '.join(ev['crashed'])}); a bounce is possible.",
                    "new_buyers": f"Avoid buying until it closes back above the 20-DMA ({money(sma20)}).",
                    "holders": f"Use bounces toward {money(sma20)} to reduce; exit on a close below {money(lo20)}."}
        short = (f" Short sellers: {short_lv['entry_style'].lower()} {money(short_lv['entry'])}, stop {money(short_lv['stop'])}, "
                 f"target {money(short_lv['target1'])}." if short_lv["reward_risk"] >= MIN_RR else "")
        return {"action": "Sell / avoid" if bias == "Strong Bearish" else "Avoid", "tone": "sell",
                "headline": f"{bias}: trend and momentum point down.",
                "new_buyers": "Avoid buying for now." + short,
                "holders": f"Consider selling. If you hold, exit on a close below {money(min(ev['s1'], lo20))}."}
    return {"action": "Wait, no clear edge", "tone": "neutral",
            "headline": f"Mixed signals (score {ev['net']:+d}): neither buyers nor sellers are in control.",
            "new_buyers": f"Wait for a close above the 20-day high ({money(hi20)}) or a dip to support near {money(ev['s1'])}.",
            "holders": f"Hold with a stop under the 20-day low ({money(lo20)})."}


def upside(df, ev, long_lv):
    x = df.iloc[-1]
    c = float(x["close"])
    pct_to = lambda v: _r((v / c - 1) * 100) if v else None  # noqa: E731
    bull_targets = [p for p in ev["chart"] if p["direction"] == "bull" and p["target"] and p["target"] > c
                    and p["status"] in ("Forming", "Breakout")]
    best = max(bull_targets, key=lambda p: p["target"], default=None)
    return {
        "target1": long_lv["target1"], "target1_pct": pct_to(long_lv["target1"]),
        "target2": long_lv["target2"], "target2_pct": pct_to(long_lv["target2"]),
        "stop": long_lv["stop"], "stop_pct": pct_to(long_lv["stop"]),
        "high_52w": _r(x["hi52"]), "high_52w_pct": pct_to(float(x["hi52"])) if pd.notna(x["hi52"]) else None,
        "pattern": best["name"] if best else None, "pattern_target": best["target"] if best else None,
        "pattern_target_pct": pct_to(best["target"]) if best else None,
    }

# %%
# ---- Build every stock's profile -------------------------------------------------------------

def new_listing_profile(sym, raw, meta, res):
    """Recent listings (under 60 sessions): the trend rules need 50/200-day averages, so give an honest,
    simpler read based on the range it has traded in since listing."""
    df = raw.copy()
    n = len(df)
    c, prev = float(df["close"].iloc[-1]), float(df["close"].iloc[-2])
    hi, lo = float(df["high"].max()), float(df["low"].min())
    first_open = float(df["open"].iloc[0])
    since = pct(c, first_open)
    rsi_now = float(rsi(df["close"]).iloc[-1]) if n >= 15 else None
    sma20 = float(df["close"].rolling(20).mean().iloc[-1]) if n >= 20 else None
    traded_cr = float((df["close"] * df["volume"]).tail(20).mean() / 1e7)
    listed = df.index[0].date().isoformat()
    base = (f"Listed on {listed}, {n} sessions ago, so the trend rules (50- and 200-day averages) can't be applied yet. "
            f"It is {since:+.1f}% from its first day's open of {money(first_open)}.")
    stop = max(lo, sma20 * 0.98) if sma20 else lo
    if c >= hi * 0.98:
        v = {"action": "Watch: near its post-listing high", "tone": "wait", "headline": base,
             "new_buyers": f"A close above {money(hi)} would break out of its post-listing range; buy only then, with a stop under {money(stop)}.",
             "holders": f"Hold with a stop under {money(stop)}."}
    elif c <= lo * 1.03:
        v = {"action": "Avoid: near its post-listing low", "tone": "sell", "headline": base,
             "new_buyers": f"Avoid until it holds above {money(lo)} and recovers toward {money(sma20 or hi)}.",
             "holders": f"Exit on a close below the post-listing low ({money(lo)})."}
    else:
        v = {"action": "Wait: too new to judge", "tone": "neutral", "headline": base,
             "new_buyers": f"Wait for a close above the post-listing high ({money(hi)}), or a dip that holds above {money(lo)}.",
             "holders": f"Hold with a stop under the post-listing low ({money(lo)})."}
    notes = [f"New listing: only {n} sessions of price history"]
    if traded_cr < 1:
        notes.append(f"Thinly traded: about ₹{traded_cr:.2f} crore a day, so prices can jump and orders may fill badly")
    detail = f"{n} sessions since listing between {rs(lo)} and {rs(hi)}"
    return {
        "as_of": df.index[-1].date().isoformat(),
        "price": {"close": _r(c), "change_pct": _r(pct(c, prev)), "ret_1w": _r(ret(df, 5)) if n > 5 else None,
                  "ret_1m": _r(ret(df, 21)) if n > 21 else None, "ret_3m": None, "ret_6m": None, "ret_1y": None,
                  "high_52w": _r(hi), "low_52w": _r(lo), "pct_from_52w_high": _r(pct(c, hi)), "pct_from_52w_low": _r(pct(c, lo))},
        "technicals": {"rsi": _r(rsi_now), "adx": None, "macd": None, "atr": None, "sma20": _r(sma20), "sma50": None,
                       "sma200": None, "vol_ratio": None, "supertrend": "", "traded_value_cr": _r(traded_cr)},
        "score": {"bull": None, "bear": None, "net": None, "bias": "New listing"},
        "verdict": v,
        "upside": {"target1": None, "target1_pct": None, "target2": None, "target2_pct": None, "stop": _r(stop),
                   "stop_pct": _r(pct(stop, c)), "high_52w": _r(hi), "high_52w_pct": _r(pct(hi, c)),
                   "pattern": None, "pattern_target": None, "pattern_target_pct": None},
        "levels": {"long": {}, "short": {}, "high_20d": _r(hi), "low_20d": _r(lo)},
        "patterns": [{"rule": "K", "name": "Post-listing range", "direction": "neutral", "status": "Info",
                      "sessions_ago": None, "level": _r(hi), "target": None, "invalidation": _r(lo), "detail": detail,
                      "why": f"Post-listing range: {detail}", "weight": 0}],
        "swing_setups": [], "candles": [], "bullish": [], "bearish": [], "notes": notes, "extended": [], "crashed": [],
    }


PROFILES, INDEX_ROWS = {}, []
for sym, raw in PRICES.items():
    try:
        meta = info_of(sym)
        exchange = meta.get("exchange", "NSE")
        common = {"symbol": sym, "display_symbol": meta.get("display", sym), "exchange": exchange,
                  "bse_code": meta.get("bse_code", ""), "company": meta["name"], "industry": meta.get("industry", ""),
                  "in_fno": sym in FNO_STOCKS, "lot_size": (FNO_STOCKS.get(sym) or {}).get("lot"),
                  "in_nifty50": sym in NIFTY50, "in_nifty500": sym in NIFTY500, "generated_at": RUN_TS.isoformat(),
                  "market_bias": NIFTY_BIAS}
        df = add_indicators(raw) if len(raw) >= 60 else None
        if df is None or df["sma50"].isna().iloc[-1]:
            is_etf = sym in ETFS and sym not in NIFTY500
            res = (results_view((FUND.get(sym) or {}).get("quarters") or []) if not is_etf else
                   {"sentiment": "Not applicable", "score": 0, "latest_quarter": None, "quarters": [],
                    "points": ["ETFs don't report quarterly results; the price follows what the fund tracks."]})
            prof = {**common, "is_etf": is_etf, **new_listing_profile(sym, raw, meta, res), "results": res}
            PROFILES[sym] = prof
            INDEX_ROWS.append({"s": sym, "d": common["display_symbol"], "x": exchange, "n": meta["name"],
                               "i": meta.get("industry", ""), "b": "New listing", "v": prof["verdict"]["action"],
                               "t": prof["verdict"]["tone"], "p": prof["price"]["close"], "c": prof["price"]["change_pct"],
                               "r": res["sentiment"], "e": is_etf, "a": meta.get("aliases", "")[:120]})
            continue
        ev = evaluate(df, NIFTY_3M)
        x, prev = df.iloc[-1], df.iloc[-2]
        long_lv, short_lv = trade_levels(df, ev, "long"), trade_levels(df, ev, "short")
        highs, lows = find_pivots(df, 5, 250)
        v = verdict(df, ev, long_lv, short_lv)
        is_etf = sym in ETFS and sym not in NIFTY500
        if is_etf:
            res = {"sentiment": "Not applicable", "score": 0, "latest_quarter": None, "quarters": [],
                   "points": [f"This is an ETF tracking {meta['name'][:-4] or 'an index'}; ETFs don't report quarterly results. "
                              "Its price follows what it tracks."]}
        else:
            res = results_view((FUND.get(sym) or {}).get("quarters") or [])
        c = float(x["close"])
        notes = list(ev["info"])
        if pd.notna(x["traded_value_cr"]) and x["traded_value_cr"] < 1:
            notes.insert(0, f"Thinly traded: about ₹{x['traded_value_cr']:.2f} crore a day, so prices can jump and orders may fill badly")
        PROFILES[sym] = {
            **common, "is_etf": is_etf, "as_of": df.index[-1].date().isoformat(),
            "price": {
                "close": _r(c), "change_pct": _r(pct(c, prev["close"])), "ret_1w": _r(ev["ret_1w"]), "ret_1m": _r(ev["ret_1m"]),
                "ret_3m": _r(ev["ret_3m"]), "ret_6m": _r(ret(df, 126)), "ret_1y": _r(ret(df, min(len(df) - 1, 250))),
                "high_52w": _r(x["hi52"]), "low_52w": _r(x["lo52"]),
                "pct_from_52w_high": _r(pct(c, x["hi52"])) if pd.notna(x["hi52"]) else None,
                "pct_from_52w_low": _r(pct(c, x["lo52"])) if pd.notna(x["lo52"]) else None,
            },
            "technicals": {
                "rsi": _r(x["rsi"]), "adx": _r(x["adx"]), "macd": _r(x["macd"]), "atr": _r(x["atr"]),
                "sma20": _r(x["sma20"]), "sma50": _r(x["sma50"]), "sma200": _r(x["sma200"]) if pd.notna(x["sma200"]) else None,
                "vol_ratio": _r(ev["vol_ratio"]) if pd.notna(ev["vol_ratio"]) else None,
                "supertrend": "Green" if df["supertrend"].iloc[-1] > 0 else "Red",
                "traded_value_cr": _r(x["traded_value_cr"]),
            },
            "score": {"bull": int(ev["bull"]), "bear": int(ev["bear"]), "net": int(ev["net"]), "bias": ev["bias"]},
            "verdict": v,
            "upside": upside(df, ev, long_lv),
            "levels": {
                "long": long_lv, "short": short_lv,
                "pivot": _r(ev["pivot"]), "r1": _r(ev["r1"]), "r2": _r(ev["r2"]), "s1": _r(ev["s1"]), "s2": _r(ev["s2"]),
                "high_20d": _r(x["hi20_prev"]), "low_20d": _r(x["lo20_prev"]),
                **swing_levels(df, highs, lows),
            },
            "patterns": [p for p in ev["chart"] if p["rule"] == "K"],
            "swing_setups": [p for p in ev["chart"] if p["rule"] == "S"],
            "candles": [{"name": n, "direction": d, "why": w} for n, d, _, w in ev["patterns"]],
            "bullish": [r[3] for r in sorted(ev["reasons"], key=lambda r: -r[2]) if r[0] == "bull"],
            "bearish": [r[3] for r in sorted(ev["reasons"], key=lambda r: -r[2]) if r[0] == "bear"],
            "notes": notes, "extended": ev["extended"], "crashed": ev["crashed"],
            "results": res,
        }
        INDEX_ROWS.append({"s": sym, "d": common["display_symbol"], "x": exchange, "n": meta["name"],
                           "i": meta.get("industry", ""), "b": ev["bias"],
                           "v": v["action"], "t": v["tone"], "p": _r(c), "c": _r(pct(c, prev["close"])),
                           "r": res["sentiment"], "e": is_etf, "a": meta.get("aliases", "")[:120]})
    except Exception as exc:  # noqa: BLE001
        FAILED[sym] = f"profile: {str(exc)[:150]}"


def no_data_profile(sym, meta, common, reason):
    """Every listed stock stays searchable. When no usable price history exists (a brand-new listing, a
    rarely traded BSE stock, or a symbol the free source doesn't carry), say so plainly instead of hiding it."""
    sessions = re.search(r"only (\d+) sessions", reason or "")
    why = (f"it has only {sessions.group(1)} trading session(s) of price history so far" if sessions
           else "the free price source (Yahoo Finance) has no daily price history for it")
    close = meta.get("close")
    is_etf = sym in ETFS and sym not in NIFTY500
    res = ({"sentiment": "Not applicable", "score": 0, "latest_quarter": None, "quarters": [],
            "points": ["ETFs don't report quarterly results; the price follows what the fund tracks."]} if is_etf
           else results_view((FUND.get(sym) or {}).get("quarters") or []))
    return {
        **common, "is_etf": is_etf, "as_of": meta.get("close_date"),
        "price": {"close": close, "change_pct": meta.get("change_pct"), "ret_1w": None, "ret_1m": None, "ret_3m": None,
                  "ret_6m": None, "ret_1y": None, "high_52w": None, "low_52w": None,
                  "pct_from_52w_high": None, "pct_from_52w_low": None},
        "technicals": {"rsi": None, "adx": None, "macd": None, "atr": None, "sma20": None, "sma50": None, "sma200": None,
                       "vol_ratio": None, "supertrend": "", "traded_value_cr": None},
        "score": {"bull": None, "bear": None, "net": None, "bias": "No price data"},
        "verdict": {"action": "No price data", "tone": "neutral",
                    "headline": f"{meta['name']} is listed on {common['exchange']}, but {why}, so StockKing can't score it yet.",
                    "new_buyers": "Check the live price and chart with your broker before trading; there is no signal here.",
                    "holders": "No signal: StockKing needs daily prices to judge the trend and set a stop."},
        "upside": {"target1": None, "target1_pct": None, "target2": None, "target2_pct": None, "stop": None,
                   "stop_pct": None, "high_52w": None, "high_52w_pct": None,
                   "pattern": None, "pattern_target": None, "pattern_target_pct": None},
        "levels": {"long": {}, "short": {}, "high_20d": None, "low_20d": None},
        "patterns": [], "swing_setups": [], "candles": [], "bullish": [], "bearish": [],
        "notes": [f"No usable price history: {why}"] + (["Last close is from BSE's daily price file"] if close is not None else []),
        "extended": [], "crashed": [], "results": res,
    }


for sym in MY_SYMBOLS:
    if sym in PROFILES:
        continue
    try:
        meta = info_of(sym)
        exchange = meta.get("exchange", "NSE")
        common = {"symbol": sym, "display_symbol": meta.get("display", sym), "exchange": exchange,
                  "bse_code": meta.get("bse_code", ""), "company": meta["name"], "industry": meta.get("industry", ""),
                  "in_fno": sym in FNO_STOCKS, "lot_size": (FNO_STOCKS.get(sym) or {}).get("lot"),
                  "in_nifty50": sym in NIFTY50, "in_nifty500": sym in NIFTY500, "generated_at": RUN_TS.isoformat(),
                  "market_bias": NIFTY_BIAS}
        prof = no_data_profile(sym, meta, common, FAILED.get(sym, ""))
        PROFILES[sym] = prof
        INDEX_ROWS.append({"s": sym, "d": common["display_symbol"], "x": exchange, "n": meta["name"],
                           "i": meta.get("industry", ""), "b": "No price data", "v": "No price data", "t": "neutral",
                           "p": prof["price"]["close"], "c": prof["price"]["change_pct"],
                           "r": prof["results"]["sentiment"], "e": prof["is_etf"], "a": meta.get("aliases", "")[:120]})
    except Exception as exc:  # noqa: BLE001
        log(f"{sym}: could not add a basic entry ({str(exc)[:100]})")
log(f"Profiles: {len(PROFILES)} of {len(MY_SYMBOLS)} symbols searchable; "
    f"{sum(1 for p in PROFILES.values() if p['score']['bias'] == 'No price data')} without price history")
if PATTERN_ERRORS:
    log(f"Pattern detector errors: {PATTERN_ERRORS}")

# %%
# ---- Write one JSON per stock, the search index and the stock_profiles table ----------------

for sym, prof in PROFILES.items():
    with open(f"{STOCK_DIR}/{sym}.json", "w", encoding="utf-8") as fh:
        json.dump(clean_json(prof), fh, default=str, allow_nan=False)
INDEX_ROWS.sort(key=lambda r: r["s"])
# Each part writes its own slice of the search list; the app merges _index_1 … _index_N.
with open(f"{STOCK_DIR}/_index_{LOOKUP_SHARD}.json", "w", encoding="utf-8") as fh:
    json.dump(clean_json({"generated_at": RUN_TS.isoformat(), "market_bias": NIFTY_BIAS, "stocks": INDEX_ROWS,
                          "part": LOOKUP_SHARD, "parts": LOOKUP_SHARDS, "failed": len(FAILED), "log": LOG[-20:]}),
              fh, default=str, allow_nan=False)
to_table(pd.DataFrame([{
    "run_date": RUN_DATE, "exchange": p["exchange"], "symbol": p["symbol"], "company": p["company"], "industry": p["industry"],
    "close": p["price"]["close"], "change_pct": p["price"]["change_pct"], "bias": p["score"]["bias"],
    "net_score": p["score"]["net"], "verdict": p["verdict"]["action"], "results_sentiment": p["results"]["sentiment"],
    "patterns": "; ".join(f"{q['name']} ({q['status']})" for q in p["patterns"]),
    "swing_setups": "; ".join(q["name"] for q in p["swing_setups"]),
} for p in PROFILES.values()]), f"stock_profiles_part{LOOKUP_SHARD}")
refresh_sql_endpoint()
log(f"Stock lookup written: {len(PROFILES)} profiles ({round(time.time() - STARTED, 1)}s)")
