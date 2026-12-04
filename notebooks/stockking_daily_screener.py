# %% [markdown]
# # StockKing — Daily Nifty & F&O Screener
#
# Runs every morning (and on demand from the app's **Refresh** button). It pulls free daily
# prices for Nifty, Bank Nifty, India VIX and every NSE F&O stock, applies the rule book below,
# rejects stocks that have **already run up**, and writes the results to the `stockking_lh`
# Lakehouse (tables + a dated Excel report).
#
# **Data sources (all free, all public):**
# - Prices: Yahoo Finance daily chart data (`.NS` symbols, `^NSEI`, `^NSEBANK`, `^INDIAVIX`). May be delayed.
# - F&O universe and lot sizes: NSE public archive `fo_mktlots.csv`.
# - Nifty 50 constituents: NSE public archive `ind_nifty50list.csv`.
# - News: Google News RSS (per stock), Economic Times Markets RSS, Moneycontrol market reports RSS.
#
# **Not available:** live option premiums, OI and IV. NSE's option-chain API blocks automated access,
# so F&O ideas give the strike, expiry, lot size and structure — check the live premium with your broker.
#
# This is a rule-based technical screen. It cannot know the future and is **not investment advice**.
#
# ---
#
# ## The rule book
#
# Every rule adds to a **bull score** or a **bear score** and writes a plain-English reason.
# Net score = bull − bear. Bias: **Strong Bullish ≥ 8**, **Bullish ≥ 4**, **Neutral −3…3**,
# **Bearish ≤ −4**, **Strong Bearish ≤ −8**.
#
# ### A. Trend rules
# | # | Rule | Bullish when | Bearish when | Weight |
# |---|---|---|---|---|
# | A1 | Long-term trend | Close above 200-DMA | Close below 200-DMA | 2 |
# | A2 | Trend structure | 50-DMA above 200-DMA | 50-DMA below 200-DMA | 1 |
# | A3 | Golden / Death cross | 50-DMA crossed above 200-DMA in last 10 sessions | crossed below | 2 |
# | A4 | Short-term trend | Close above 20-DMA and 50-DMA | Close below both | 1 |
# | A5 | EMA 9/21 crossover | 9-EMA crossed above 21-EMA in last 5 sessions | crossed below | 1 |
# | A6 | Swing structure (Dow theory) | Higher highs and higher lows over 60 sessions | Lower highs and lower lows | 2 |
# | A7 | Supertrend (10, 3) | Supertrend is green (price above band) | red | 1 |
# | A8 | Supertrend flip | Turned green in last 3 sessions | Turned red | 2 |
# | A9 | ADX trend strength | ADX > 25 and +DI > −DI | ADX > 25 and −DI > +DI | 1 |
#
# ADX < 20 means no trend (range-bound) — breakout rules matter more than trend rules then.
#
# ### B. Momentum rules
# | # | Rule | Bullish | Bearish | Weight |
# |---|---|---|---|---|
# | B1 | RSI(14) zone | 50–70 and rising | 30–50 and falling | 1 |
# | B2 | RSI oversold bounce | RSI was < 30 in last 5 sessions and is now rising above 30 | RSI was > 70 and now falling below 70 | 1 |
# | B3 | RSI divergence | Price made a lower low but RSI made a higher low (last 40 sessions) | Price higher high, RSI lower high | 2 |
# | B4 | MACD crossover | MACD crossed above signal in last 3 sessions | crossed below | 2 |
# | B5 | MACD zero line | MACD above 0 | below 0 | 1 |
# | B6 | Stochastic (14,3) | %K crossed above %D from below 20 | crossed below %D from above 80 | 1 |
# | B7 | Relative strength vs Nifty | 3-month return beats Nifty by > 5 pts | lags by > 5 pts | 1 |
#
# ### C. Volatility rules
# | # | Rule | Meaning | Weight |
# |---|---|---|---|
# | C1 | Bollinger squeeze | Band width in bottom 10% of the last 6 months → a big move is building (info only) | 0 |
# | C2 | Band breakout | Close above upper band with above-average volume = bullish thrust; below lower band = bearish | 1 |
# | C3 | ATR | Used to size stops (2 × ATR) and to judge if a move is unusually large | — |
#
# ### D. Volume rules
# | # | Rule | Bullish | Bearish | Weight |
# |---|---|---|---|---|
# | D1 | Volume surge | Up day on volume > 1.5× 20-day average (accumulation) | Down day on > 1.5× (distribution) | 1 |
# | D2 | OBV trend | On-balance volume rising over 20 sessions | falling | 1 |
# | D3 | Breakout volume | Breakout on ≥ 1.5× average volume (confirmed) | Breakout on < 1× volume (weak, may fail) / breakdown on ≥ 1.5× | 1 |
# | D4 | Pullback volume | Volume dries up (< 0.8×) while price pulls back to support | — | 1 |
# | D5 | Volume trend | 20-day average volume > 1.2× the 50-day average in an uptrend | same in a downtrend | 1 |
#
# ### E. Price action and level rules
# | # | Rule | Bullish | Bearish | Weight |
# |---|---|---|---|---|
# | E1 | 20-day breakout | Close above the prior 20-day high | Close below the prior 20-day low | 2 |
# | E2 | 52-week breakout | Close at a new 52-week high | New 52-week low | 2 |
# | E3 | **Upside from bottom** (bottom reversal) | Within 8% of the 52-week low **and** a bullish reversal candle or RSI bounce | Within 8% of 52-week low with no reversal = falling knife | 2 / 1 |
# | E4 | Pullback to support | In an uptrend, low touched the rising 20- or 50-DMA (within 1.5%) and closed above it | In a downtrend, high touched falling 20/50-DMA and closed below | 2 |
# | E5 | Double bottom / top | Moved to section K (with forming / breakout / failed states) | — | — |
# | E6 | Gap | Gap up that held (close above prior high) | Gap down that held | 1 |
# | E7 | Pivot levels | Close above yesterday's R1 | Close below S1 | 1 |
# | E8 | Inside bar / NR7 | Compression — breakout pending (info only) | — | 0 |
#
# ### F. Candlestick patterns (last 1–3 candles; context matters)
# A *reversal* pattern only counts when the trend before it points the other way
# (a hammer only matters after a fall). "Downtrend" = close below 20-DMA or down > 3% over 5 sessions.
#
# | Pattern | Candles | Type | Rule |
# |---|---|---|---|
# | Hammer | 1 | Bullish reversal | After a fall; lower shadow ≥ 2× body, tiny upper shadow |
# | Inverted hammer | 1 | Bullish reversal (needs confirmation) | After a fall; upper shadow ≥ 2× body, tiny lower shadow |
# | Dragonfly doji | 1 | Bullish reversal | After a fall; open≈close≈high, long lower shadow |
# | Bullish marubozu | 1 | Bullish continuation | Big green body, almost no shadows |
# | Bullish engulfing | 2 | Bullish reversal | Green body fully engulfs the prior red body |
# | Bullish harami | 2 | Bullish reversal | Small green body inside a big prior red body |
# | Piercing line | 2 | Bullish reversal | Opens below prior close, closes above the middle of the prior red body |
# | Tweezer bottom | 2 | Bullish reversal | Two candles with the same low after a fall |
# | Morning star | 3 | Bullish reversal | Big red, small-body star, big green closing above red's midpoint |
# | Three white soldiers | 3 | Bullish continuation | Three strong green candles, each closing higher |
# | Bullish kicker | 2 | Strong bullish | Red candle followed by a green candle gapping above its open |
# | Hanging man | 1 | Bearish reversal | After a rise; hammer shape |
# | Shooting star | 1 | Bearish reversal | After a rise; long upper shadow, small body at bottom |
# | Gravestone doji | 1 | Bearish reversal | After a rise; open≈close≈low, long upper shadow |
# | Bearish marubozu | 1 | Bearish continuation | Big red body, almost no shadows |
# | Bearish engulfing | 2 | Bearish reversal | Red body fully engulfs the prior green body |
# | Bearish harami | 2 | Bearish reversal | Small red body inside a big prior green body |
# | Dark cloud cover | 2 | Bearish reversal | Opens above prior close, closes below middle of prior green body |
# | Tweezer top | 2 | Bearish reversal | Two candles with the same high after a rise |
# | Evening star | 3 | Bearish reversal | Big green, small star, big red closing below green's midpoint |
# | Three black crows | 3 | Bearish continuation | Three strong red candles, each closing lower |
# | Bearish kicker | 2 | Strong bearish | Green candle followed by a red candle gapping below its open |
# | Doji / Spinning top | 1 | Indecision | Tiny body — trend may pause; warns at extremes |
#
# Reversal patterns score 2, continuation patterns 1, kickers 3, indecision 0 (info).
#
# ### K. Chart patterns (swing pivots over up to 250 sessions)
# Each pattern has a **trigger line**, a **measured-move target** and an **invalidation** level, and a state:
# *Forming* (not triggered, price within 10% of the trigger — info only, score 0), *Breakout* (closed
# through the trigger and holding: score 2 within 5 sessions, 1 afterwards; dropped after 15 sessions
# unless still within 12% of the line and under 30 sessions), *Failed* (broke, then closed back through
# the line — scores 1 the other way).
#
# | Pattern | Direction | Rule |
# |---|---|---|
# | Cup and handle | Bullish | Two rims within 5%, 30–250 sessions apart; cup 12–40% deep with the low in the middle 60% of the cup; handle 2–20% deep, 5–40 sessions, staying in the upper 60% of the cup. Trigger = rim; target = rim + cup depth |
# | Inverse head and shoulders / Head and shoulders | Bullish / Bearish | Last three swing lows (highs): middle one ≥ 3% beyond the shoulders, shoulders within 6%, ≥ 8 sessions apart. Trigger = neckline; target = neckline ± head depth |
# | Double / triple bottom, double / triple top | Bullish / Bearish | 2 or 3 swing lows (highs) within 3%, ≥ 10 sessions apart, after a ≥ 8% move into them. Trigger = peak (trough) between them |
# | Ascending / descending triangle | Bullish / Bearish | Flat resistance with rising lows / flat support with falling highs, range narrowing by ≥ 25% |
# | Symmetrical triangle | Either | Falling highs and rising lows; the side it closes through decides the direction |
# | Falling wedge / rising wedge | Bullish / Bearish | Both lines falling (rising) and converging |
# | Rising / falling channel | Info | Parallel trend lines; shows support and resistance |
# | Bull flag / bear flag | Bullish / Bearish | ≥ 10% pole in ≤ 15 sessions, then a 5–50% pullback (bounce) on lighter volume. Trigger = pole top (bottom); target = trigger ± pole |
# | Trading range / range breakout | Info / ±1 | 30 sessions inside a 3–12% box with ≥ 2 touches each side |
# | Volatility contraction (VCP) | Bullish | Three shrinking pullbacks (first ≥ 8%, last ≤ 10%) within 25% of the 52-week high, volume drying up |
#
# ### S. Swing setups (1–4 week trades, latest session)
# | # | Setup | Bullish | Bearish | Weight |
# |---|---|---|---|---|
# | S1 | 21-EMA pullback | Uptrend (close > 50-DMA > 200-DMA), dip to the rising 21-EMA, green close | Mirror in a downtrend | 1 |
# | S2 | Fibonacci retracement | Pullback into 38.2–61.8% of the last ≥ 10% up-leg, then a close above yesterday's high | Bounce into 38.2–61.8% of a down-leg, close below yesterday's low | 2 |
# | S3 | Swing structure turn | New higher swing low, confirmed by a close above that day's high | New lower swing high, confirmed | 1 |
# | S4 | Breakout retest | 20-day breakout 3–15 sessions ago, came back within 2% of the level and held | Breakdown retest rejected | 2 |
#
# ### R. Top picks history
# Every scan stores the app's Top picks (same gates as the Top picks page, using the scan's close) in
# `top_picks_history`. Each stock is graded from its **first** suggestion with the rule-O method and
# written to `Files/reports/top_picks.json` (last 45 days) for the 3D / 5D / 10D / 1M slicer.
#
# ### T. Stock lookup (separate notebook: `stockking_stock_lookup`)
# Every Nifty 500 and F&O stock gets the full rule book (A–S), long and short trade levels, swing and
# Fibonacci levels, a plain buy / wait / sell verdict and its last quarterly results (Yahoo Finance)
# with a positive / mixed / negative read. Writes `Files/reports/stocks/<SYMBOL>.json` and `_index.json`.
#
# ### G. "Already grown" filter — never suggest a stock that already ran
# A stock is **excluded from buy ideas** (marked *Extended — wait for pullback*) if ANY is true:
# 1. 1-month return > 12% (`MAX_RET_1M`)
# 2. Close more than 15% above its 50-DMA
# 3. RSI(14) > 75
# 4. 3-month return > 35%
# 5. Close above the upper Bollinger band **and** RSI > 70
#
# The mirror filter excludes stocks that already crashed from short ideas.
#
# ### M. Momentum leaders — already up but still strong (separate, higher-risk list)
# A stock that failed rule G is **not lost**: it goes to the *Momentum leaders* list if ALL hold:
# 1. Close above the 20-DMA; Supertrend green
# 2. ADX > 25 **and rising** (trend still strengthening)
# 3. Not parabolic: ≤ 25% above the 50-DMA and RSI ≤ 82
# 4. Volume backs the move: 20-day volume > 50-day average, or a breakout on ≥ 1.5× volume
# 5. No bearish reversal candle today
#
# Plan: **buy on a dip, never chase** — entry near the 9-EMA / 20-DMA, stop below the 20-DMA
# (or 1.5×ATR), Target 1 = 2R within the ATR cap. F&O: spreads only. Stocks that fail a check are
# listed in `skipped_picks` with the reason.
#
# ### N. New suggestions
# Each scan compares its picks with a **baseline scan**: the last scan of the previous trading day
# (or today's first scan if there is no earlier day). A pick (side + symbol) not in the baseline is
# flagged **NEW**. Every scan's picks are appended to `picks_history`, which is what makes this possible.
#
# ### O. Track record (accuracy)
# Every scan appends its picks to `picks_history` (never deleted). Each pick is graded against the
# levels it was **first** suggested with, using daily highs and lows after the suggestion day:
# - "Buy above" / "Sell below" ideas only count once price trades through the entry ("Not triggered" otherwise).
# - Stop and target touched on the same day counts as **Stop hit** (conservative).
# - After Target 1 the idea keeps running for Target 2; a later stop does not undo Target 1.
# - Hit rate = (Target 1 + Target 2) ÷ (targets + stops). Open ideas use the latest price.
# Results go to the `pick_outcomes` table and `Files/reports/accuracy.json`.
#
# ### P. Sector outlook (separate notebook: `stockking_sectors`)
# 14 NSE sector indices with a full year of data. Each gets the same rule engine (A–F) plus:
# relative strength vs the Nifty (±2 when it beats/lags by more than 2 pts over a month) and breadth
# from NSE's official constituent list (±2 when ≥ 65% / ≤ 35% of measured members are above their
# 20-DMA). Score ≥ 8 "Strong setup", ≥ 4 "Building strength", ≤ −4 "Under pressure", else "Mixed".
# Headlines are shown as context only; they are not used in the score.
#
# ### Q. Gold & Silver ETFs (separate notebook: `stockking_metals`)
# Tata Gold, Tata Silver and other large gold/silver ETFs get the rule engine and long trade levels.
# International gold/silver (COMEX) and USD/INR are shown as the drivers; gold is also converted to
# ₹ per 10 g before Indian duty and GST.
#
# ### H. Liquidity and trade quality
# - Average daily traded value (20 sessions) must be ≥ ₹25 crore.
# - **Entry:** breakout setups buy *above* today's high (+0.1%); pullback/reversal setups buy near the close.
# - **Stop:** the higher of the 10-session swing low and Entry − 2×ATR (never tighter than 1×ATR).
# - **Target 1:** Entry + 2 × risk (2R), capped at 4.5 × ATR from entry so it fits a typical 1-month move.
#   If the cap leaves reward:risk below 1.5, the idea is dropped (listed in `skipped_picks`).
# - **Target 2:** next resistance (52-week high / pivot R2) if beyond T1, else 3R.
# - **Room to run:** % distance to the 52-week high — more room ranks higher.
# - Ideas are swing trades (1–4 weeks).
#
# ### I. F&O rules
# - Only stocks in NSE's F&O list (lot sizes from `fo_mktlots.csv`).
# - **Strong Bullish + ADX > 20:** Buy ATM Call, or a Bull Call Spread (buy ATM CE, sell CE near Target 1).
# - **Bullish:** Bull Call Spread only (defined risk).
# - **Bearish / Strong Bearish:** Bear Put Spread (buy ATM PE, sell PE near Target 1) / Buy ATM Put.
# - Expiry: the monthly expiry (last Tuesday of the month); roll to next month inside 15 days of expiry
#   (swing trades need time; near-expiry options lose value fast).
# - Index ideas obey rule G too: an overbought Nifty gets "wait for pullback", not a fresh call.
#   Exchange holidays can move expiry — always confirm on NSE.
# - Strikes use typical NSE strike steps by price; confirm the strike exists in the live chain.
#
# ### J. Market context (Nifty)
# - Nifty and Bank Nifty get the same trend/momentum rules.
# - India VIX: < 13 calm, 13–18 normal, 18–25 elevated, > 25 fear.
# - Breadth: % of F&O stocks above their 50- and 200-DMA; advancers vs decliners.
# - When Nifty is Bearish, long ideas are flagged *against market trend*.

# %%
import csv
import datetime as dt
import html
import io
import json
import math
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote
from xml.etree import ElementTree as ET

import numpy as np
import pandas as pd
import requests

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
RUN_TS = dt.datetime.now(IST)
RUN_ID = RUN_TS.strftime("%Y%m%d%H%M%S")
RUN_DATE = RUN_TS.strftime("%Y-%m-%d")
HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; StockKing-screener/1.0)",
    "Accept": "*/*",
}
MIN_TRADED_VALUE_CR = 25.0
# "Already grown" thresholds (rule G). Lower = stricter.
MAX_RET_1M = 12.0          # % gain in 1 month
MAX_ABOVE_50DMA = 15.0     # % above the 50-DMA
MAX_RSI = 75.0
MAX_RET_3M = 35.0
MIN_DAYS_TO_EXPIRY = 15    # roll options to next month inside this window
MIN_RR = 1.5               # minimum reward:risk after the realism cap
TOP_MOMENTUM = 8
MOMENTUM_MAX_ABOVE_50DMA = 25.0   # beyond this the move is parabolic
MOMENTUM_MAX_RSI = 82.0
MAX_TARGET_ATR = 4.5       # T1 may be at most 4.5 x ATR away (about a 1-month typical move)
TOP_LONG = 10
TOP_SHORT = 5
STARTED = time.time()
LOG = []


def log(msg):
    LOG.append(msg)
    print(msg)


def http_get(url, timeout=20, tries=3):
    last = None
    for attempt in range(tries):
        try:
            r = requests.get(url, headers=HEADERS, timeout=timeout)
            if r.status_code == 429:
                time.sleep(2 * (attempt + 1))
                continue
            r.raise_for_status()
            return r
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(1 + attempt)
    raise RuntimeError(f"GET failed: {url[:80]} ({last})")

# %%
# ---- Universe: NSE F&O stocks + lot sizes, Nifty 50 constituents ----------------------


def load_fno_lots():
    text = http_get("https://nsearchives.nseindia.com/content/fo/fo_mktlots.csv").text
    rows = list(csv.reader(io.StringIO(text)))
    header = [c.strip() for c in rows[0]]
    month_cols = header[2:]
    indices, stocks = {}, {}
    section = "index"
    for row in rows[1:]:
        cells = [c.strip() for c in row]
        if len(cells) < 3:
            continue
        if cells[0].lower().startswith("derivatives on individual"):
            section = "stock"
            continue
        if cells[1].upper() == "SYMBOL":
            continue
        lot = next((int(c) for c in cells[2:] if c.isdigit()), None)
        if not lot:
            continue
        (indices if section == "index" else stocks)[cells[1]] = {
            "name": cells[0], "lot": lot, "month": month_cols[0] if month_cols else "",
        }
    return indices, stocks


def load_nifty50():
    text = http_get("https://archives.nseindia.com/content/indices/ind_nifty50list.csv").text
    df = pd.read_csv(io.StringIO(text))
    df.columns = [c.strip() for c in df.columns]
    return {r["Symbol"].strip(): {"name": r["Company Name"].strip(), "industry": r["Industry"].strip()}
            for _, r in df.iterrows()}


FNO_INDICES, FNO_STOCKS = load_fno_lots()
NIFTY50 = load_nifty50()
UNIVERSE = sorted(set(FNO_STOCKS) | set(NIFTY50))
log(f"Universe: {len(UNIVERSE)} stocks ({len(FNO_STOCKS)} F&O, {len(NIFTY50)} Nifty 50)")

# %%
# ---- Prices -------------------------------------------------------------------------------


def yahoo_symbol(nse_symbol):
    # Indices (^NSEI) and BSE-only stocks (NSE.BO) are already Yahoo tickers.
    return nse_symbol if nse_symbol.startswith("^") or nse_symbol.endswith(".BO") else f"{nse_symbol}.NS"


def fetch_history(symbol, rng="2y", min_sessions=60):
    url = (f"https://query1.finance.yahoo.com/v8/finance/chart/{quote(symbol)}"
           f"?range={rng}&interval=1d&includePrePost=false")
    data = http_get(url).json()
    res = (data.get("chart") or {}).get("result") or []
    if not res:
        raise RuntimeError("no chart data")
    res = res[0]
    q = res["indicators"]["quote"][0]
    df = pd.DataFrame({
        "open": q.get("open"), "high": q.get("high"), "low": q.get("low"),
        "close": q.get("close"), "volume": q.get("volume"),
    }, index=pd.to_datetime(res["timestamp"], unit="s", utc=True).tz_convert(IST).normalize())
    df = df.dropna(subset=["open", "high", "low", "close"])
    df["volume"] = df["volume"].fillna(0)
    df = df[~df.index.duplicated(keep="last")]
    if len(df) < min_sessions:
        raise RuntimeError(f"only {len(df)} sessions of history")
    return df


def fetch_many(symbols, min_sessions=60, workers=8):
    out, failed = {}, {}

    def one(sym):
        try:
            return sym, fetch_history(yahoo_symbol(sym), min_sessions=min_sessions), None
        except Exception as exc:  # noqa: BLE001
            return sym, None, str(exc)[:200]

    with ThreadPoolExecutor(max_workers=workers) as pool:
        for sym, df, err in pool.map(one, symbols):
            if df is not None:
                out[sym] = df
            else:
                failed[sym] = err
    return out, failed


INDEX_SYMBOLS = {"NIFTY 50": "^NSEI", "NIFTY BANK": "^NSEBANK", "INDIA VIX": "^INDIAVIX"}
INDEX_DATA = {name: fetch_history(sym) for name, sym in INDEX_SYMBOLS.items()}
PRICES, FAILED = fetch_many(UNIVERSE)
log(f"Prices: {len(PRICES)} ok, {len(FAILED)} failed")

# %%
# ---- Indicators ---------------------------------------------------------------------------


def rsi(close, n=14):
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean()
    rs = gain / loss.replace(0, np.nan)
    return (100 - 100 / (1 + rs)).fillna(100)


def supertrend(df, n=10, mult=3.0):
    hl2 = (df["high"] + df["low"]) / 2
    atr = df["atr"]
    upper = (hl2 + mult * atr).to_numpy()
    lower = (hl2 - mult * atr).to_numpy()
    close = df["close"].to_numpy()
    fu, fl = upper.copy(), lower.copy()
    direction = np.ones(len(df))
    for i in range(1, len(df)):
        fu[i] = upper[i] if (upper[i] < fu[i - 1] or close[i - 1] > fu[i - 1]) else fu[i - 1]
        fl[i] = lower[i] if (lower[i] > fl[i - 1] or close[i - 1] < fl[i - 1]) else fl[i - 1]
        if close[i] > fu[i - 1]:
            direction[i] = 1
        elif close[i] < fl[i - 1]:
            direction[i] = -1
        else:
            direction[i] = direction[i - 1]
    return pd.Series(direction, index=df.index)


def add_indicators(df):
    df = df.copy()
    c, h, l, v = df["close"], df["high"], df["low"], df["volume"]
    for n in (20, 50, 200):
        df[f"sma{n}"] = c.rolling(n).mean()
    df["ema9"] = c.ewm(span=9, adjust=False).mean()
    df["ema21"] = c.ewm(span=21, adjust=False).mean()
    df["rsi"] = rsi(c)
    ema12, ema26 = c.ewm(span=12, adjust=False).mean(), c.ewm(span=26, adjust=False).mean()
    df["macd"] = ema12 - ema26
    df["macd_sig"] = df["macd"].ewm(span=9, adjust=False).mean()
    low14, high14 = l.rolling(14).min(), h.rolling(14).max()
    df["stoch_k"] = 100 * (c - low14) / (high14 - low14).replace(0, np.nan)
    df["stoch_d"] = df["stoch_k"].rolling(3).mean()
    mid, sd = c.rolling(20).mean(), c.rolling(20).std()
    df["bb_up"], df["bb_lo"] = mid + 2 * sd, mid - 2 * sd
    df["bb_width"] = (df["bb_up"] - df["bb_lo"]) / mid
    prev_c = c.shift(1)
    tr = pd.concat([h - l, (h - prev_c).abs(), (l - prev_c).abs()], axis=1).max(axis=1)
    df["atr"] = tr.ewm(alpha=1 / 14, adjust=False).mean()
    up_move, down_move = h.diff(), -l.diff()
    plus_dm = np.where((up_move > down_move) & (up_move > 0), up_move, 0.0)
    minus_dm = np.where((down_move > up_move) & (down_move > 0), down_move, 0.0)
    atr_s = tr.ewm(alpha=1 / 14, adjust=False).mean()
    df["plus_di"] = 100 * pd.Series(plus_dm, index=df.index).ewm(alpha=1 / 14, adjust=False).mean() / atr_s
    df["minus_di"] = 100 * pd.Series(minus_dm, index=df.index).ewm(alpha=1 / 14, adjust=False).mean() / atr_s
    dx = 100 * (df["plus_di"] - df["minus_di"]).abs() / (df["plus_di"] + df["minus_di"]).replace(0, np.nan)
    df["adx"] = dx.ewm(alpha=1 / 14, adjust=False).mean()
    df["obv"] = (np.sign(c.diff()).fillna(0) * v).cumsum()
    df["vol20"] = v.rolling(20).mean()
    df["vol50"] = v.rolling(50).mean()
    df["hi20_prev"] = h.shift(1).rolling(20).max()
    df["lo20_prev"] = l.shift(1).rolling(20).min()
    df["hi52"] = h.rolling(252, min_periods=120).max()
    df["lo52"] = l.rolling(252, min_periods=120).min()
    df["traded_value_cr"] = (c * v).rolling(20).mean() / 1e7
    df["supertrend"] = supertrend(df)
    return df


def pct(a, b):
    return (a / b - 1) * 100 if b else np.nan


def ret(df, sessions):
    return pct(df["close"].iloc[-1], df["close"].iloc[-1 - sessions]) if len(df) > sessions else np.nan

# %%
# ---- Candlestick patterns -----------------------------------------------------------------


def candle_parts(row):
    o, h, l, c = row["open"], row["high"], row["low"], row["close"]
    rng = max(h - l, 1e-9)
    body = abs(c - o)
    return o, h, l, c, rng, body, h - max(o, c), min(o, c) - l


def detect_candles(df):
    """Returns a list of (pattern, direction, weight, explanation) for the latest session."""
    found = []
    if len(df) < 25:
        return found
    d0, d1, d2 = df.iloc[-1], df.iloc[-2], df.iloc[-3]
    o, h, l, c, rng, body, up, lo = candle_parts(d0)
    o1, h1, l1, c1, rng1, body1, up1, lo1 = candle_parts(d1)
    o2, h2, l2, c2, rng2, body2, up2, lo2 = candle_parts(d2)
    avg_body = (df["close"] - df["open"]).abs().iloc[-21:-1].mean()
    fell = c1 < d1["sma20"] or pct(c1, df["close"].iloc[-7]) < -3
    rose = c1 > d1["sma20"] or pct(c1, df["close"].iloc[-7]) > 3
    green, red = c > o, c < o
    green1, red1 = c1 > o1, c1 < o1
    big = body > 1.2 * avg_body
    big1 = body1 > 1.2 * avg_body
    doji = body <= 0.1 * rng

    def add(name, direction, weight, why):
        found.append((name, direction, weight, why))

    # One-candle patterns
    if doji and up < 0.1 * rng and lo > 0.6 * rng and fell:
        add("Dragonfly doji", "bull", 2, "Dragonfly doji after a fall: sellers pushed down, buyers closed it at the high")
    elif doji and lo < 0.1 * rng and up > 0.6 * rng and rose:
        add("Gravestone doji", "bear", 2, "Gravestone doji after a rise: buyers pushed up, sellers closed it at the low")
    elif doji:
        add("Doji", "neutral", 0, "Doji: indecision, the trend may pause")
    if not doji and lo >= 2 * body and up <= 0.15 * rng:
        if fell:
            add("Hammer", "bull", 2, "Hammer after a fall: strong rejection of lower prices")
        elif rose:
            add("Hanging man", "bear", 2, "Hanging man after a rise: selling pressure appeared")
    if not doji and up >= 2 * body and lo <= 0.15 * rng:
        if fell:
            add("Inverted hammer", "bull", 1, "Inverted hammer after a fall: buyers testing higher (needs confirmation)")
        elif rose:
            add("Shooting star", "bear", 2, "Shooting star after a rise: rally rejected at the highs")
    if body >= 0.9 * rng and big:
        if green:
            add("Bullish marubozu", "bull", 1, "Bullish marubozu: buyers in control from open to close")
        else:
            add("Bearish marubozu", "bear", 1, "Bearish marubozu: sellers in control from open to close")
    if not doji and body < 0.3 * rng and up > body and lo > body:
        add("Spinning top", "neutral", 0, "Spinning top: indecision")

    # Two-candle patterns
    if red1 and green and o <= c1 and c >= o1 and body > body1:
        add("Bullish engulfing", "bull", 2 if fell else 1, "Bullish engulfing: today's green body swallowed yesterday's red body")
    if green1 and red and o >= c1 and c <= o1 and body > body1:
        add("Bearish engulfing", "bear", 2 if rose else 1, "Bearish engulfing: today's red body swallowed yesterday's green body")
    if red1 and big1 and green and o > c1 and c < o1 and body < 0.5 * body1 and fell:
        add("Bullish harami", "bull", 2, "Bullish harami: selling momentum stalled inside yesterday's range")
    if green1 and big1 and red and o < c1 and c > o1 and body < 0.5 * body1 and rose:
        add("Bearish harami", "bear", 2, "Bearish harami: buying momentum stalled inside yesterday's range")
    if red1 and big1 and green and o < c1 and c > (o1 + c1) / 2 and c < o1:
        add("Piercing line", "bull", 2, "Piercing line: opened lower but closed above the middle of yesterday's red candle")
    if green1 and big1 and red and o > c1 and c < (o1 + c1) / 2 and c > o1:
        add("Dark cloud cover", "bear", 2, "Dark cloud cover: opened higher but closed below the middle of yesterday's green candle")
    if fell and red1 and green and abs(l - l1) <= 0.002 * c:
        add("Tweezer bottom", "bull", 2, "Tweezer bottom: same low tested twice and held")
    if rose and green1 and red and abs(h - h1) <= 0.002 * c:
        add("Tweezer top", "bear", 2, "Tweezer top: same high rejected twice")
    if red1 and green and o > o1 and big:
        add("Bullish kicker", "bull", 3, "Bullish kicker: gapped above yesterday's open and kept going")
    if green1 and red and o < o1 and big:
        add("Bearish kicker", "bear", 3, "Bearish kicker: gapped below yesterday's open and kept falling")

    # Three-candle patterns
    red2, green2 = c2 < o2, c2 > o2
    big2 = body2 > 1.2 * avg_body
    if red2 and big2 and body1 < 0.3 * body2 and green and c > (o2 + c2) / 2:
        add("Morning star", "bull", 2, "Morning star: big red, a small pause, then a strong green recovery")
    if green2 and big2 and body1 < 0.3 * body2 and red and c < (o2 + c2) / 2:
        add("Evening star", "bear", 2, "Evening star: big green, a small pause, then a strong red reversal")
    if green2 and green1 and green and c > c1 > c2 and o1 > o2 and o > o1 and up < 0.3 * body and up1 < 0.3 * body1:
        add("Three white soldiers", "bull", 1, "Three white soldiers: three strong up days in a row")
    if red2 and red1 and red and c < c1 < c2 and o1 < o2 and o < o1 and lo < 0.3 * body and lo1 < 0.3 * body1:
        add("Three black crows", "bear", 1, "Three black crows: three strong down days in a row")
    return found

# %%
# ---- Chart rules --------------------------------------------------------------------------


def swing_points(series, window=5):
    s = series.to_numpy()
    highs, lows = [], []
    for i in range(window, len(s) - window):
        seg = s[i - window:i + window + 1]
        if s[i] == seg.max():
            highs.append(s[i])
        if s[i] == seg.min():
            lows.append(s[i])
    return highs, lows


def crossed(a, b, sessions):
    """+1 if a crossed above b within the last `sessions`, -1 if below, else 0."""
    diff = (a - b).iloc[-(sessions + 1):]
    sign = np.sign(diff.to_numpy())
    for i in range(1, len(sign)):
        if sign[i - 1] <= 0 < sign[i]:
            return 1 if sign[-1] > 0 else 0
        if sign[i - 1] >= 0 > sign[i]:
            return -1 if sign[-1] < 0 else 0
    return 0


def evaluate(df, nifty_ret_3m=None):
    """Applies rule book A–G. Returns a dict with scores, reasons, patterns and flags."""
    x = df.iloc[-1]
    prev = df.iloc[-2]
    bull, bear, reasons, info = 0, 0, [], []

    def b(rule, w, why):
        nonlocal bull
        bull += w
        reasons.append(("bull", rule, w, why))

    def s(rule, w, why):
        nonlocal bear
        bear += w
        reasons.append(("bear", rule, w, why))

    c = x["close"]
    # A. Trend
    if pd.notna(x["sma200"]):
        (b if c > x["sma200"] else s)("A1", 2, f"Close {'above' if c > x['sma200'] else 'below'} 200-DMA ({x['sma200']:.1f}): long-term {'up' if c > x['sma200'] else 'down'}trend")
        (b if x["sma50"] > x["sma200"] else s)("A2", 1, f"50-DMA {'above' if x['sma50'] > x['sma200'] else 'below'} 200-DMA")
        gc = crossed(df["sma50"], df["sma200"], 10)
        if gc == 1:
            b("A3", 2, "Golden cross: 50-DMA crossed above 200-DMA in the last 10 sessions")
        elif gc == -1:
            s("A3", 2, "Death cross: 50-DMA crossed below 200-DMA in the last 10 sessions")
    if c > x["sma20"] and c > x["sma50"]:
        b("A4", 1, "Close above 20- and 50-DMA: short-term uptrend")
    elif c < x["sma20"] and c < x["sma50"]:
        s("A4", 1, "Close below 20- and 50-DMA: short-term downtrend")
    ec = crossed(df["ema9"], df["ema21"], 5)
    if ec == 1:
        b("A5", 1, "9-EMA crossed above 21-EMA recently")
    elif ec == -1:
        s("A5", 1, "9-EMA crossed below 21-EMA recently")
    highs, lows = swing_points(df["close"].iloc[-60:], 4)
    if len(highs) >= 2 and len(lows) >= 2:
        if highs[-1] > highs[-2] and lows[-1] > lows[-2]:
            b("A6", 2, "Higher highs and higher lows: uptrend structure")
        elif highs[-1] < highs[-2] and lows[-1] < lows[-2]:
            s("A6", 2, "Lower highs and lower lows: downtrend structure")
    st, st_prev3 = df["supertrend"].iloc[-1], df["supertrend"].iloc[-4]
    if st > 0:
        b("A7", 1, "Supertrend(10,3) is green")
        if st_prev3 < 0:
            b("A8", 2, "Supertrend flipped green in the last 3 sessions")
    else:
        s("A7", 1, "Supertrend(10,3) is red")
        if st_prev3 > 0:
            s("A8", 2, "Supertrend flipped red in the last 3 sessions")
    if x["adx"] > 25:
        if x["plus_di"] > x["minus_di"]:
            b("A9", 1, f"ADX {x['adx']:.0f} with +DI on top: strong uptrend")
        else:
            s("A9", 1, f"ADX {x['adx']:.0f} with -DI on top: strong downtrend")
    elif x["adx"] < 20:
        info.append(f"ADX {x['adx']:.0f}: no clear trend (range-bound)")

    # B. Momentum
    r, r_prev = x["rsi"], prev["rsi"]
    if 50 <= r <= 70 and r > r_prev:
        b("B1", 1, f"RSI {r:.0f} in the bullish zone and rising")
    elif 30 <= r < 50 and r < r_prev:
        s("B1", 1, f"RSI {r:.0f} in the bearish zone and falling")
    recent_rsi = df["rsi"].iloc[-6:-1]
    if recent_rsi.min() < 30 and r > 30 and r > r_prev:
        b("B2", 1, "RSI bounced back above 30 from oversold")
    if recent_rsi.max() > 70 and r < 70 and r < r_prev:
        s("B2", 1, "RSI fell back below 70 from overbought")
    win = df.iloc[-40:]
    first, second = win.iloc[:20], win.iloc[20:]
    if second["low"].min() < first["low"].min() and second["rsi"].min() > first["rsi"].min() and r < 50:
        b("B3", 2, "Bullish RSI divergence: price made a lower low, RSI a higher low")
    if second["high"].max() > first["high"].max() and second["rsi"].max() < first["rsi"].max() and r > 50:
        s("B3", 2, "Bearish RSI divergence: price made a higher high, RSI a lower high")
    mc = crossed(df["macd"], df["macd_sig"], 3)
    if mc == 1:
        b("B4", 2, "MACD crossed above its signal line")
    elif mc == -1:
        s("B4", 2, "MACD crossed below its signal line")
    (b if x["macd"] > 0 else s)("B5", 1, f"MACD {'above' if x['macd'] > 0 else 'below'} zero")
    sc = crossed(df["stoch_k"], df["stoch_d"], 2)
    if sc == 1 and df["stoch_k"].iloc[-3:].min() < 20:
        b("B6", 1, "Stochastic turned up from oversold")
    elif sc == -1 and df["stoch_k"].iloc[-3:].max() > 80:
        s("B6", 1, "Stochastic turned down from overbought")
    r3 = ret(df, 63)
    if nifty_ret_3m is not None and pd.notna(r3):
        if r3 - nifty_ret_3m > 5:
            b("B7", 1, f"Outperforming Nifty by {r3 - nifty_ret_3m:.1f} pts over 3 months")
        elif r3 - nifty_ret_3m < -5:
            s("B7", 1, f"Lagging Nifty by {nifty_ret_3m - r3:.1f} pts over 3 months")

    # C. Volatility
    bw = df["bb_width"].iloc[-126:]
    if bw.notna().sum() > 60 and x["bb_width"] <= bw.quantile(0.10):
        info.append("Bollinger squeeze: volatility at a 6-month low, a big move is building")
    vol_ratio = x["volume"] / x["vol20"] if x["vol20"] else np.nan
    if c > x["bb_up"] and vol_ratio > 1.2:
        b("C2", 1, "Closed above the upper Bollinger band on above-average volume")
    elif c < x["bb_lo"] and vol_ratio > 1.2:
        s("C2", 1, "Closed below the lower Bollinger band on above-average volume")

    # D. Volume
    if vol_ratio > 1.5:
        if c > prev["close"]:
            b("D1", 1, f"Up day on {vol_ratio:.1f}x average volume (accumulation)")
        elif c < prev["close"]:
            s("D1", 1, f"Down day on {vol_ratio:.1f}x average volume (distribution)")
    obv_slope = df["obv"].iloc[-1] - df["obv"].iloc[-21]
    if obv_slope > 0:
        b("D2", 1, "On-balance volume rising over 20 sessions")
    elif obv_slope < 0:
        s("D2", 1, "On-balance volume falling over 20 sessions")

    # E. Price action and levels
    breakout = False
    if c > x["hi20_prev"]:
        b("E1", 2, f"Broke out above the 20-day high ({x['hi20_prev']:.1f})")
        breakout = True
    elif c < x["lo20_prev"]:
        s("E1", 2, f"Broke below the 20-day low ({x['lo20_prev']:.1f})")
    if pd.notna(x["hi52"]) and x["high"] >= x["hi52"]:
        b("E2", 2, "New 52-week high")
        breakout = True
    elif pd.notna(x["lo52"]) and x["low"] <= x["lo52"]:
        s("E2", 2, "New 52-week low")
    patterns = detect_candles(df)
    bull_candle = any(p[1] == "bull" and p[2] >= 2 for p in patterns)
    bear_candle = any(p[1] == "bear" and p[2] >= 2 for p in patterns)
    near_low = pd.notna(x["lo52"]) and c <= x["lo52"] * 1.08
    near_high = pd.notna(x["hi52"]) and c >= x["hi52"] * 0.92
    if near_low:
        if bull_candle or (recent_rsi.min() < 35 and r > r_prev):
            b("E3", 2, "Upside from bottom: near the 52-week low with a bullish reversal signal")
        else:
            s("E3", 1, "Near the 52-week low with no reversal yet (falling knife)")
    pullback = False
    for ma in ("sma20", "sma50"):
        rising = df[ma].iloc[-1] > df[ma].iloc[-6]
        if rising and c > x[ma] and x["low"] <= x[ma] * 1.015 and c > x["sma200"]:
            b("E4", 2, f"Pulled back to the rising {ma.upper().replace('SMA', '')}-DMA and bounced")
            pullback = True
            break
        falling = df[ma].iloc[-1] < df[ma].iloc[-6]
        if falling and c < x[ma] and x["high"] >= x[ma] * 0.985 and c < x["sma200"]:
            s("E4", 2, f"Rallied into the falling {ma.upper().replace('SMA', '')}-DMA and was rejected")
            break
    # E5 (double bottom / top) now lives in section K with the other chart patterns.
    chart = chart_patterns(df)
    for p in chart:
        if p["weight"] and p["direction"] == "bull":
            b(p["rule"], p["weight"], p["why"])
        elif p["weight"] and p["direction"] == "bear":
            s(p["rule"], p["weight"], p["why"])
        else:
            info.append(p["why"])
    if x["open"] > prev["high"] and c > prev["high"]:
        b("E6", 1, "Gap up that held above yesterday's high")
    elif x["open"] < prev["low"] and c < prev["low"]:
        s("E6", 1, "Gap down that held below yesterday's low")
    pp = (prev["high"] + prev["low"] + prev["close"]) / 3
    r1, s1 = 2 * pp - prev["low"], 2 * pp - prev["high"]
    r2 = pp + (prev["high"] - prev["low"])
    if c > r1:
        b("E7", 1, f"Closed above pivot R1 ({r1:.1f})")
    elif c < s1:
        s("E7", 1, f"Closed below pivot S1 ({s1:.1f})")
    # D3-D5. Volume confirmation
    if breakout:
        if vol_ratio >= 1.5:
            b("D3", 1, f"Breakout confirmed by {vol_ratio:.1f}x average volume")
        elif vol_ratio < 1.0:
            s("D3", 1, f"Weak breakout: volume only {vol_ratio:.1f}x average, may fail")
            info.append("Breakout lacks volume")
    if c < x["lo20_prev"] and vol_ratio >= 1.5:
        s("D3", 1, f"Breakdown confirmed by {vol_ratio:.1f}x average volume")
    if pullback:
        pull_vol = df["volume"].iloc[-3:].mean() / x["vol20"] if x["vol20"] else np.nan
        if pull_vol < 0.8:
            b("D4", 1, f"Volume dried up on the pullback ({pull_vol:.1f}x): sellers are not pressing")
    if pd.notna(x["vol50"]) and x["vol50"] > 0:
        vtrend = x["vol20"] / x["vol50"]
        if vtrend > 1.2 and c > x["sma50"]:
            b("D5", 1, f"Participation rising: 20-day volume {vtrend:.1f}x the 50-day average in an uptrend")
        elif vtrend > 1.2 and c < x["sma50"]:
            s("D5", 1, f"Selling participation rising: 20-day volume {vtrend:.1f}x the 50-day average in a downtrend")

    if x["high"] < prev["high"] and x["low"] > prev["low"]:
        info.append("Inside bar: compression, breakout pending")
    if (df["high"] - df["low"]).iloc[-1] == (df["high"] - df["low"]).iloc[-7:].min():
        info.append("NR7: narrowest range in 7 sessions")

    # F. Candlesticks
    for name, direction, weight, why in patterns:
        if direction == "bull":
            b("F", weight, why)
        elif direction == "bear":
            s("F", weight, why)
        else:
            info.append(why)

    # G. Already-grown / already-crashed filters
    r1m, r3m = ret(df, 21), ret(df, 63)
    above50 = pct(c, x["sma50"])
    extended = []
    if r1m > MAX_RET_1M:
        extended.append(f"up {r1m:.0f}% in 1 month")
    if above50 > MAX_ABOVE_50DMA:
        extended.append(f"{above50:.0f}% above 50-DMA")
    if r > MAX_RSI:
        extended.append(f"RSI {r:.0f} overbought")
    if r3m > MAX_RET_3M:
        extended.append(f"up {r3m:.0f}% in 3 months")
    if c > x["bb_up"] and r > 70:
        extended.append("above upper Bollinger band with RSI > 70")
    crashed = []
    if r1m < -MAX_RET_1M:
        crashed.append(f"down {abs(r1m):.0f}% in 1 month")
    if above50 < -MAX_ABOVE_50DMA:
        crashed.append(f"{abs(above50):.0f}% below 50-DMA")
    if r < 100 - MAX_RSI:
        crashed.append(f"RSI {r:.0f} deeply oversold")
    if r3m < -MAX_RET_3M:
        crashed.append(f"down {abs(r3m):.0f}% in 3 months")

    net = bull - bear
    bias = ("Strong Bullish" if net >= 8 else "Bullish" if net >= 4 else
            "Strong Bearish" if net <= -8 else "Bearish" if net <= -4 else "Neutral")
    return {
        "bull": bull, "bear": bear, "net": net, "bias": bias,
        "reasons": reasons, "info": info, "patterns": patterns, "chart": chart,
        "extended": extended, "crashed": crashed,
        "breakout": breakout, "pullback": pullback, "near_low": near_low, "near_high": near_high,
        "pivot": pp, "r1": r1, "r2": r2, "s1": s1, "s2": pp - (prev["high"] - prev["low"]),
        "ret_1w": ret(df, 5), "ret_1m": r1m, "ret_3m": r3m, "above50": above50,
        "vol_ratio": vol_ratio,
        "bear_candle": bear_candle,
        "adx_rising": bool(df["adx"].iloc[-1] > df["adx"].iloc[-6]),
        "vol_trend": float(x["vol20"] / x["vol50"]) if pd.notna(x["vol50"]) and x["vol50"] else np.nan,
    }

# %%
# ---- Chart patterns and swing setups -------------------------------------------------------
# Rule book sections K (chart patterns) and S (swing setups). Every detector returns plain dicts
# with the trigger level, the measured-move target and the invalidation level, so the stock
# lookup page can show them. A detector that errors is skipped and counted, never fatal.

PATTERN_ERRORS = {}


def rs(value):
    """Rupees with sensible precision: ₹13.42, ₹835.40, ₹3,480."""
    value = float(value)
    return f"₹{value:,.2f}" if abs(value) < 1000 else f"₹{value:,.0f}"


def _r(value):
    return None if value is None or not np.isfinite(value) else round(float(value), 2)


def find_pivots(df, window=5, lookback=250):
    """Confirmed swing highs and lows as (position, price), oldest first."""
    n = len(df)
    h = df["high"].to_numpy(dtype=float)
    l = df["low"].to_numpy(dtype=float)
    highs, lows = [], []
    for i in range(max(n - lookback, window), n - window):
        if h[i] == h[i - window:i + window + 1].max() and not (highs and i - highs[-1][0] <= window):
            highs.append((i, float(h[i])))
        if l[i] == l[i - window:i + window + 1].min() and not (lows and i - lows[-1][0] <= window):
            lows.append((i, float(l[i])))
    return highs, lows


def break_state(df, level_at, start, direction):
    """Where the latest close stands against a pattern's trigger line.

    level_at is a number (horizontal line) or a function of the bar position (sloped line).
    Returns (state, sessions_ago): Forming (not broken, within 10%), Breakout (broken and holding,
    fresh or still near the line), Failed (broke, then closed back through it), or None (stale/far).
    """
    level = level_at if callable(level_at) else (lambda i, v=float(level_at): v)
    cl = df["close"].to_numpy(dtype=float)
    n = len(cl)
    sign = 1 if direction == "bull" else -1
    k = next((i for i in range(max(start, 1), n) if (cl[i] - level(i)) * sign > 0), None)
    now = level(n - 1)
    if now <= 0:
        return None, None
    if k is None:
        return ("Forming", None) if (now - cl[-1]) * sign / now <= 0.10 else (None, None)
    ago = n - 1 - k
    if (cl[-1] - now) * sign <= 0:
        return ("Failed", ago) if ago <= 20 else (None, ago)
    stretch = (cl[-1] - now) * sign / now
    if ago <= 15 or (ago <= 30 and stretch <= 0.12):
        return "Breakout", ago
    return None, ago


def make_pattern(name, direction, state, ago, level, target, invalid, detail, rule="K", weight=None):
    if state is None:
        return None
    if state == "Failed":
        direction = "bear" if direction == "bull" else "bull"
        why = f"{name} failed: broke {'above' if direction == 'bear' else 'below'} {rs(level)} but closed back through it"
        weight = 1 if weight is None else weight
    elif state == "Breakout":
        verb = "breakout above" if direction == "bull" else "breakdown below"
        when = "today" if ago == 0 else f"{ago} session{'s' if ago != 1 else ''} ago"
        why = f"{name} {verb} {rs(level)} ({when}): {detail}"
        weight = (2 if ago <= 5 else 1) if weight is None else weight
    elif state == "Forming":
        trigger = "above" if direction == "bull" else "below" if direction == "bear" else "outside"
        why = f"{name} forming: {detail}. It triggers on a close {trigger} {rs(level)}"
        weight = 0
    else:  # Info: a channel or range the price is trading inside
        why = f"{name}: {detail}"
        weight = 0
    return {
        "rule": rule, "name": name, "direction": direction, "status": state, "sessions_ago": ago,
        "level": _r(level), "target": _r(target), "invalidation": _r(invalid),
        "detail": detail, "why": why, "weight": weight,
    }


def cup_and_handle(df, highs, lows):
    h, l, cl = (df[k].to_numpy(dtype=float) for k in ("high", "low", "close"))
    n = len(df)
    best = None
    for a, (i_l, h_l) in enumerate(highs):
        for i_r, h_r in highs[a + 1:]:
            if not 30 <= i_r - i_l <= 250 or abs(h_r - h_l) / h_l > 0.05:
                continue
            rim = max(h_l, h_r)
            if h[i_l + 1:i_r].max(initial=0) > rim * 1.01:
                continue
            i_b = i_l + int(np.argmin(l[i_l:i_r + 1]))
            bottom = l[i_b]
            depth = (rim - bottom) / rim
            if not 0.12 <= depth <= 0.40 or not 0.2 <= (i_b - i_l) / (i_r - i_l) <= 0.8:
                continue
            k = next((i for i in range(i_r + 1, n) if cl[i] > rim), n)
            if not 5 <= k - i_r <= 40:
                continue
            handle_low = l[i_r + 1:k].min()
            handle = (h_r - handle_low) / h_r
            if not 0.02 <= handle <= 0.20 or handle_low < bottom + 0.4 * (rim - bottom):
                continue
            if best is None or i_r > best[1]:
                best = (i_l, i_r, rim, bottom, handle_low, depth, handle)
    if not best:
        return []
    i_l, i_r, rim, bottom, handle_low, depth, handle = best
    state, ago = break_state(df, rim, i_r + 1, "bull")
    detail = (f"cup {depth * 100:.0f}% deep over {i_r - i_l} sessions (rims {rs(h[i_l])} and {rs(h[i_r])}, "
              f"low {rs(bottom)}), handle {handle * 100:.0f}% deep")
    return [make_pattern("Cup and handle", "bull", state, ago, rim, rim + (rim - bottom), handle_low, detail)]


def head_and_shoulders(df, highs, lows):
    h, l = df["high"].to_numpy(dtype=float), df["low"].to_numpy(dtype=float)
    n = len(df)
    out = []
    for direction, piv in (("bull", lows), ("bear", highs)):
        if len(piv) < 3:
            continue
        (i1, p1), (i2, p2), (i3, p3) = piv[-3:]
        if i3 < n - 60 or min(i2 - i1, i3 - i2) < 8:
            continue
        if direction == "bull":
            if not (p2 < min(p1, p3) * 0.97 and abs(p1 - p3) / min(p1, p3) <= 0.06) or l[i3 + 1:].min(initial=p3) < p3 * 0.99:
                continue
            neck = h[i1:i3 + 1].max()
            name, target = "Inverse head and shoulders", neck + (neck - p2)
        else:
            if not (p2 > max(p1, p3) * 1.03 and abs(p1 - p3) / min(p1, p3) <= 0.06) or h[i3 + 1:].max(initial=p3) > p3 * 1.01:
                continue
            neck = l[i1:i3 + 1].min()
            name, target = "Head and shoulders", neck - (p2 - neck)
        state, ago = break_state(df, neck, i3 + 1, direction)
        detail = f"shoulders {rs(p1)} and {rs(p3)}, head {rs(p2)}, neckline {rs(neck)}"
        out.append(make_pattern(name, direction, state, ago, neck, target, p3, detail))
    return out


def tops_and_bottoms(df, highs, lows):
    h, l = df["high"].to_numpy(dtype=float), df["low"].to_numpy(dtype=float)
    n = len(df)
    out = []
    for direction, piv in (("bull", lows), ("bear", highs)):
        recent = [p for p in piv if p[0] >= n - 120]
        for count in (3, 2):
            if len(recent) < count:
                continue
            pts = recent[-count:]
            prices = [p for _, p in pts]
            if (max(prices) - min(prices)) / min(prices) > 0.03 or pts[-1][0] - pts[0][0] < 10 * (count - 1):
                continue
            i_first, i_last = pts[0][0], pts[-1][0]
            if direction == "bull":
                if l[i_last + 1:].min(initial=prices[-1]) < min(prices) * 0.98:
                    continue
                level = h[i_first:i_last + 1].max()
                base = min(prices)
                if level / base - 1 < 0.05 or h[max(0, i_first - 40):i_first].max(initial=0) < base * 1.08:
                    continue
                name = "Triple bottom" if count == 3 else "Double bottom"
                target, invalid = level + (level - base), base
            else:
                if h[i_last + 1:].max(initial=prices[-1]) > max(prices) * 1.02:
                    continue
                level = l[i_first:i_last + 1].min()
                base = max(prices)
                if 1 - level / base < 0.05 or l[max(0, i_first - 40):i_first].min(initial=1e18) > base * 0.92:
                    continue
                name = "Triple top" if count == 3 else "Double top"
                target, invalid = level - (base - level), base
            state, ago = break_state(df, level, i_last + 1, direction)
            detail = f"{count} {'lows' if direction == 'bull' else 'highs'} near {rs(base)}, {'peak' if direction == 'bull' else 'trough'} between them {rs(level)}"
            out.append(make_pattern(name, direction, state, ago, level, target, invalid, detail))
            break
    return out


def triangles_and_wedges(df):
    hp, lp = find_pivots(df, window=3, lookback=90)
    n = len(df)
    hp, lp = hp[-4:], lp[-4:]
    if len(hp) < 2 or len(lp) < 2:
        return []
    start = min(hp[0][0], lp[0][0])
    if n - start < 20:
        return []
    c = float(df["close"].iloc[-1])
    sh, ih = np.polyfit([p[0] for p in hp], [p[1] for p in hp], 1)
    sl, il = np.polyfit([p[0] for p in lp], [p[1] for p in lp], 1)
    upper = lambda i: sh * i + ih  # noqa: E731
    lower = lambda i: sl * i + il  # noqa: E731
    nh, nl = sh / c * 100, sl / c * 100  # slope as % of price per session
    w0, w1 = upper(start) - lower(start), upper(n - 1) - lower(n - 1)
    if w0 <= 0 or w1 <= 0:
        return []
    flat, converging = 0.06, w1 < w0 * 0.75
    since = max(hp[-1][0], lp[-1][0]) + 1
    span = f"over {n - start} sessions, resistance {rs(upper(n - 1))}, support {rs(lower(n - 1))}"
    if converging and abs(nh) <= flat and nl > flat:
        kind = ("Ascending triangle", "bull")
    elif converging and abs(nl) <= flat and nh < -flat:
        kind = ("Descending triangle", "bear")
    elif converging and nh < -flat and nl > flat:
        kind = ("Symmetrical triangle", "both")
    elif converging and nh > flat and nl > flat:
        kind = ("Rising wedge", "bear")
    elif converging and nh < -flat and nl < -flat:
        kind = ("Falling wedge", "bull")
    elif abs(nh) > flat and np.sign(nh) == np.sign(nl) and abs(nh - nl) <= 0.35 * max(abs(nh), abs(nl)):
        if not lower(n - 1) * 0.98 <= c <= upper(n - 1) * 1.02:
            return []  # price has already left the channel
        name = "Rising channel" if nh > 0 else "Falling channel"
        return [make_pattern(name, "bull" if nh > 0 else "bear", "Info", None, upper(n - 1), None,
                             lower(n - 1) if nh > 0 else upper(n - 1), span)]
    else:
        return []
    name, direction = kind
    out = []
    for d in (("bull", "bear") if direction == "both" else (direction,)):
        line = upper if d == "bull" else lower
        state, ago = break_state(df, line, since, d)
        if state in ("Breakout", "Failed") or direction != "both":
            target = line(n - 1) + w0 if d == "bull" else line(n - 1) - w0
            invalid = lower(n - 1) if d == "bull" else upper(n - 1)
            out.append(make_pattern(name, d, state, ago, line(n - 1), target, invalid, span))
            break
    else:
        if lower(n - 1) <= c <= upper(n - 1):
            out.append(make_pattern(name, "neutral", "Forming", None, upper(n - 1), None, lower(n - 1),
                                    span + "; a close outside either line decides the direction"))
    return out


def flags(df):
    h, l, v = (df[k].to_numpy(dtype=float) for k in ("high", "low", "volume"))
    n = len(df)
    atr = float(df["atr"].iloc[-1])
    out = []
    for direction in ("bull", "bear"):
        if direction == "bull":
            i_t = n - 25 + int(np.argmax(h[n - 25:n - 3]))
            i_s = i_t - 15 + int(np.argmin(l[i_t - 15:i_t + 1]))
            top, base = h[i_t], l[i_s]
            move, pole = top / base - 1, top - base
            pull = top - l[i_t + 1:].min()
        else:
            i_t = n - 25 + int(np.argmin(l[n - 25:n - 3]))
            i_s = i_t - 15 + int(np.argmax(h[i_t - 15:i_t + 1]))
            top, base = l[i_t], h[i_s]
            move, pole = 1 - top / base, base - top
            pull = h[i_t + 1:].max() - top
        if move < 0.10 or i_t - i_s < 3 or pole < 3 * atr or not 0.05 * pole <= pull <= 0.5 * pole:
            continue
        if v[i_t + 1:].mean() >= v[i_s:i_t + 1].mean():
            continue  # a flag should be quieter than its pole
        name = "Bull flag" if direction == "bull" else "Bear flag"
        invalid = top - pull if direction == "bull" else top + pull
        target = top + pole if direction == "bull" else top - pole
        state, ago = break_state(df, top, i_t + 1, direction)
        detail = (f"{move * 100:.0f}% {'rise' if direction == 'bull' else 'fall'} in {i_t - i_s} sessions, then a "
                  f"{pull / pole * 100:.0f}% {'pullback' if direction == 'bull' else 'bounce'} on lighter volume")
        out.append(make_pattern(name, direction, state, ago, top, target, invalid, detail))
    return out


def trading_range(df):
    w = df.iloc[-31:-1]
    top, bottom = float(w["high"].max()), float(w["low"].min())
    width = top / bottom - 1
    if not 0.03 <= width <= 0.12:
        return []
    if (w["high"] >= top * 0.985).sum() < 2 or (w["low"] <= bottom * 1.015).sum() < 2:
        return []
    c = float(df["close"].iloc[-1])
    detail = f"30 sessions between {rs(bottom)} and {rs(top)} ({width * 100:.0f}% wide)"
    if c > top:
        return [make_pattern("Range breakout", "bull", "Breakout", 0, top, top + (top - bottom), bottom, detail, weight=1)]
    if c < bottom:
        return [make_pattern("Range breakdown", "bear", "Breakout", 0, bottom, bottom - (top - bottom), top, detail, weight=1)]
    return [make_pattern("Trading range", "neutral", "Info", None, top, None, bottom, detail + "; buy near support, wait for a close outside")]


def vcp(df):
    x = df.iloc[-1]
    if not (pd.notna(x["hi52"]) and x["close"] >= x["hi52"] * 0.75 and x["close"] > x["sma50"]):
        return []
    hp, lp = find_pivots(df, window=3, lookback=90)
    seq = sorted([(i, p, "H") for i, p in hp] + [(i, p, "L") for i, p in lp])
    drops = [((a[1] - b[1]) / a[1], a[0], a[1], b[1]) for a, b in zip(seq, seq[1:]) if a[2] == "H" and b[2] == "L"]
    if len(drops) < 3:
        return []
    d1, d2, d3 = drops[-3:]
    if not (d1[0] > d2[0] > d3[0] and d1[0] >= 0.08 and d3[0] <= 0.10):
        return []
    if not df["volume"].iloc[-10:].mean() < x["vol50"]:
        return []
    level = d3[2]
    state, ago = break_state(df, level, d3[1] + 1, "bull")
    detail = f"pullbacks shrinking {d1[0] * 100:.0f}% → {d2[0] * 100:.0f}% → {d3[0] * 100:.0f}% with volume drying up"
    return [make_pattern("Volatility contraction (VCP)", "bull", state, ago, level, level * (1 + d1[0]), d3[3], detail)]


def swing_setups(df, highs, lows):
    """Section S: swing-trade entries (1-4 week holds) on the latest session."""
    x, prev = df.iloc[-1], df.iloc[-2]
    c, n = float(x["close"]), len(df)
    h, l, cl = (df[k].to_numpy(dtype=float) for k in ("high", "low", "close"))
    atr = float(x["atr"])
    out = []

    def add(name, direction, weight, detail, entry, stop):
        out.append({"rule": "S", "name": name, "direction": direction, "status": "Active", "sessions_ago": 0,
                    "level": _r(entry), "target": None, "invalidation": _r(stop), "detail": detail,
                    "why": f"Swing setup, {name}: {detail}", "weight": weight})

    # S1. Pullback to the 21-EMA inside a trend
    e21, e21_old = float(x["ema21"]), float(df["ema21"].iloc[-6])
    if pd.notna(x["sma200"]):
        if c > x["sma50"] > x["sma200"] and e21 > e21_old and x["low"] <= e21 * 1.01 and c > e21 and c > x["open"]:
            add("21-EMA pullback", "bull", 1, f"uptrend dipped to the rising 21-EMA ({rs(e21)}) and closed green",
                x["high"] * 1.001, min(x["low"], e21) - 0.5 * atr)
        elif c < x["sma50"] < x["sma200"] and e21 < e21_old and x["high"] >= e21 * 0.99 and c < e21 and c < x["open"]:
            add("21-EMA rejection", "bear", 1, f"downtrend bounced into the falling 21-EMA ({rs(e21)}) and closed red",
                x["low"] * 0.999, max(x["high"], e21) + 0.5 * atr)
    # S2. Fibonacci retracement of the last swing leg
    if highs and lows:
        (i_h, p_h), (i_lo, p_lo) = highs[-1], lows[-1]
        if i_lo < i_h and p_h / p_lo - 1 >= 0.10:
            leg = p_h - p_lo
            f382, f618 = p_h - 0.382 * leg, p_h - 0.618 * leg
            dip = l[i_h + 1:].min(initial=p_h)
            if f618 * 0.99 <= dip <= f382 and c > prev["high"] and c > f618:
                zone = "50-61.8%" if dip <= p_h - 0.5 * leg else "38.2-50%"
                add("Fibonacci pullback bounce", "bull", 2,
                    f"bounced from the {zone} retracement ({rs(dip)}) of the {rs(p_lo)}→{rs(p_h)} up-leg", c, dip - 0.5 * atr)
        elif i_h < i_lo and 1 - p_lo / p_h >= 0.10:
            leg = p_h - p_lo
            f382, f618 = p_lo + 0.382 * leg, p_lo + 0.618 * leg
            pop = h[i_lo + 1:].max(initial=p_lo)
            if f382 <= pop <= f618 * 1.01 and c < prev["low"] and c < f618:
                add("Fibonacci rally rejected", "bear", 2,
                    f"bounce stalled at the {rs(pop)} retracement of the {rs(p_h)}→{rs(p_lo)} down-leg", c, pop + 0.5 * atr)
    # S3. Higher swing low / lower swing high, confirmed by today's close
    if len(lows) >= 2 and lows[-1][1] > lows[-2][1] and n - 1 - lows[-1][0] <= 12 and c > h[lows[-1][0]] and c > prev["close"]:
        add("Higher swing low", "bull", 1, f"new swing low {rs(lows[-1][1])} is above the previous {rs(lows[-2][1])}",
            c, lows[-1][1] * 0.995)
    if len(highs) >= 2 and highs[-1][1] < highs[-2][1] and n - 1 - highs[-1][0] <= 12 and c < l[highs[-1][0]] and c < prev["close"]:
        add("Lower swing high", "bear", 1, f"new swing high {rs(highs[-1][1])} is below the previous {rs(highs[-2][1])}",
            c, highs[-1][1] * 1.005)
    # S4. Breakout (or breakdown) that came back to retest the level and held
    hi20, lo20 = df["hi20_prev"].to_numpy(dtype=float), df["lo20_prev"].to_numpy(dtype=float)
    for ago in range(3, 16):
        i = n - 1 - ago
        if cl[i] > hi20[i] and cl[i - 1] <= hi20[i - 1]:
            lvl = hi20[i]
            if l[i + 1:].min() <= lvl * 1.02 and cl[i + 1:].min() >= lvl * 0.98 and c > lvl and c > x["open"]:
                add("Breakout retest held", "bull", 2, f"broke above {rs(lvl)} {ago} sessions ago, came back to test it and held",
                    c, lvl * 0.98 - 0.5 * atr)
            break
        if cl[i] < lo20[i] and cl[i - 1] >= lo20[i - 1]:
            lvl = lo20[i]
            if h[i + 1:].max() >= lvl * 0.98 and cl[i + 1:].max() <= lvl * 1.02 and c < lvl and c < x["open"]:
                add("Breakdown retest failed", "bear", 2, f"broke below {rs(lvl)} {ago} sessions ago, bounced back to it and was rejected",
                    c, lvl * 1.02 + 0.5 * atr)
            break
    return out


def swing_levels(df, highs, lows):
    """Last swing high/low and the Fibonacci levels between them (for the lookup page)."""
    if not highs or not lows:
        return {}
    p_h, p_lo = highs[-1][1], lows[-1][1]
    leg = p_h - p_lo
    c = float(df["close"].iloc[-1])
    up_leg = lows[-1][0] < highs[-1][0]
    fib = (lambda r: p_h - r * leg) if up_leg else (lambda r: p_lo + r * leg)
    return {
        "swing_high": _r(p_h), "swing_low": _r(p_lo), "leg": "up" if up_leg else "down",
        "fib_382": _r(fib(0.382)), "fib_50": _r(fib(0.5)), "fib_618": _r(fib(0.618)),
        "position_pct": _r((c - p_lo) / leg * 100) if leg > 0 else None,
    }


def chart_patterns(df):
    """All section K and S detections for the latest session. Never raises."""
    if len(df) < 80:
        return []
    try:
        highs, lows = find_pivots(df, 5, 250)
    except Exception as exc:  # noqa: BLE001
        PATTERN_ERRORS["pivots"] = PATTERN_ERRORS.get("pivots", 0) + 1
        return []
    detectors = (
        ("cup_and_handle", lambda: cup_and_handle(df, highs, lows)),
        ("head_and_shoulders", lambda: head_and_shoulders(df, highs, lows)),
        ("tops_and_bottoms", lambda: tops_and_bottoms(df, highs, lows)),
        ("triangles_and_wedges", lambda: triangles_and_wedges(df)),
        ("flags", lambda: flags(df)),
        ("trading_range", lambda: trading_range(df)),
        ("vcp", lambda: vcp(df)),
        ("swing_setups", lambda: swing_setups(df, highs, lows)),
    )
    found = []
    for name, detect in detectors:
        try:
            found += [p for p in detect() if p]
        except Exception as exc:  # noqa: BLE001
            PATTERN_ERRORS[name] = PATTERN_ERRORS.get(name, 0) + 1
            PATTERN_ERRORS[name + "_last"] = str(exc)[:120]
    return found

# %%
# ---- Trade levels and F&O ----------------------------------------------------------------


def trade_levels(df, ev, side):
    x = df.iloc[-1]
    atr = x["atr"]
    c = x["close"]
    if side == "long":
        entry = x["high"] * 1.001 if ev["breakout"] else c
        swing = df["low"].iloc[-10:].min() * 0.999
        stop = max(swing, entry - 2 * atr)
        if entry - stop < atr:
            stop = entry - atr
        risk = entry - stop
        t1 = min(entry + 2 * risk, entry + MAX_TARGET_ATR * atr)
        cands = [v for v in (x["hi52"], ev["r2"]) if pd.notna(v) and v > t1]
        t2 = min(cands) if cands else entry + 3 * risk
        style = "Buy above" if ev["breakout"] else "Buy near"
    else:
        breakdown = c < x["lo20_prev"]
        entry = x["low"] * 0.999 if breakdown else c
        swing = df["high"].iloc[-10:].max() * 1.001
        stop = min(swing, entry + 2 * atr)
        if stop - entry < atr:
            stop = entry + atr
        risk = stop - entry
        t1 = max(entry - 2 * risk, entry - MAX_TARGET_ATR * atr)
        cands = [v for v in (x["lo52"], ev["s2"]) if pd.notna(v) and v < t1]
        t2 = max(cands) if cands else entry - 3 * risk
        style = "Sell below" if entry < c else "Sell near"
    return {
        "entry": round(entry, 2), "stop": round(stop, 2), "target1": round(t1, 2), "target2": round(t2, 2),
        "risk_pct": round(abs(entry - stop) / entry * 100, 2), "entry_style": style,
        "reward_risk": round(abs(t1 - entry) / abs(entry - stop), 2),
    }


def strike_step(price):
    for limit, step in ((100, 1), (250, 2.5), (500, 5), (1000, 10), (2500, 20), (5000, 50), (10000, 100)):
        if price < limit:
            return step
    return 250


def round_strike(price, step):
    return round(round(price / step) * step, 2)


def monthly_expiry(today):
    """Last Tuesday of the month; roll to next month inside 7 days of expiry."""
    def last_tuesday(year, month):
        nxt = dt.date(year + (month == 12), month % 12 + 1, 1)
        d = nxt - dt.timedelta(days=1)
        while d.weekday() != 1:
            d -= dt.timedelta(days=1)
        return d
    exp = last_tuesday(today.year, today.month)
    if (exp - today).days < MIN_DAYS_TO_EXPIRY:
        y, m = (today.year + 1, 1) if today.month == 12 else (today.year, today.month + 1)
        exp = last_tuesday(y, m)
    return exp


EXPIRY = monthly_expiry(RUN_TS.date())


def fno_idea(symbol, lot, price, levels, bias, adx, side):
    step = strike_step(price)
    atm = round_strike(price, step)
    far = round_strike(levels["target1"], step)
    if side == "long":
        if far <= atm:
            far = atm + step
        if bias == "Strong Bullish" and adx > 20:
            strategy = "Buy ATM Call  (or Bull Call Spread)"
            legs = f"BUY {symbol} {atm:g} CE  |  alt: BUY {atm:g} CE + SELL {far:g} CE"
        else:
            strategy = "Bull Call Spread"
            legs = f"BUY {symbol} {atm:g} CE + SELL {symbol} {far:g} CE"
        view = "Bullish"
    else:
        if far >= atm:
            far = atm - step
        if bias == "Strong Bearish" and adx > 20:
            strategy = "Buy ATM Put  (or Bear Put Spread)"
            legs = f"BUY {symbol} {atm:g} PE  |  alt: BUY {atm:g} PE + SELL {far:g} PE"
        else:
            strategy = "Bear Put Spread"
            legs = f"BUY {symbol} {atm:g} PE + SELL {symbol} {far:g} PE"
        view = "Bearish"
    return {
        "symbol": symbol, "view": view, "strategy": strategy, "legs": legs,
        "expiry": EXPIRY.isoformat(), "lot_size": lot, "atm_strike": atm, "far_strike": far,
        "strike_step": step, "underlying_entry": levels["entry"], "underlying_stop": levels["stop"],
        "underlying_target": levels["target1"],
        "exit_rule": (f"Exit if {symbol} closes {'below' if side == 'long' else 'above'} {levels['stop']:g}, "
                      f"book profit near {levels['target1']:g}, or 5 sessions before expiry."),
        "premium": "Check live premium with your broker (NSE option chain not accessible)",
        "notes": "Confirm strike exists and expiry date on NSE; holidays can move expiry.",
    }

# %%
# ---- Analyse indices and stocks -----------------------------------------------------------

INDEX_IND = {k: add_indicators(v) for k, v in INDEX_DATA.items() if k != "INDIA VIX"}
NIFTY_3M = ret(INDEX_IND["NIFTY 50"], 63)

def chart_label(p):
    """Short pattern label, e.g. "Cup and handle (Breakout)"."""
    return p["name"] if p["status"] in ("Active", "Info") else f"{p['name']} ({p['status']})"


signals, analysed = [], {}
for sym, raw in PRICES.items():
    try:
        df = add_indicators(raw)
        if df["sma50"].isna().iloc[-1]:
            continue
        ev = evaluate(df, NIFTY_3M)
        analysed[sym] = (df, ev)
        x = df.iloc[-1]
        signals.append({
            "run_date": RUN_DATE, "symbol": sym,
            "company": (NIFTY50.get(sym) or FNO_STOCKS.get(sym) or {}).get("name", sym),
            "industry": (NIFTY50.get(sym) or {}).get("industry", ""),
            "in_nifty50": sym in NIFTY50, "in_fno": sym in FNO_STOCKS,
            "lot_size": (FNO_STOCKS.get(sym) or {}).get("lot"),
            "close": round(float(x["close"]), 2), "change_pct": round(pct(x["close"], df["close"].iloc[-2]), 2),
            "ret_1w": round(ev["ret_1w"], 2), "ret_1m": round(ev["ret_1m"], 2), "ret_3m": round(ev["ret_3m"], 2),
            "rsi": round(float(x["rsi"]), 1), "adx": round(float(x["adx"]), 1),
            "macd": round(float(x["macd"]), 3), "atr": round(float(x["atr"]), 2),
            "sma20": round(float(x["sma20"]), 2), "sma50": round(float(x["sma50"]), 2),
            "sma200": round(float(x["sma200"]), 2) if pd.notna(x["sma200"]) else None,
            "high_52w": round(float(x["hi52"]), 2) if pd.notna(x["hi52"]) else None,
            "low_52w": round(float(x["lo52"]), 2) if pd.notna(x["lo52"]) else None,
            "pct_from_52w_high": round(pct(x["close"], x["hi52"]), 2) if pd.notna(x["hi52"]) else None,
            "traded_value_cr": round(float(x["traded_value_cr"]), 1),
            "volume": int(x["volume"]), "vol_ratio": round(float(ev["vol_ratio"]), 2) if pd.notna(ev["vol_ratio"]) else None,
            "bull_score": ev["bull"], "bear_score": ev["bear"], "net_score": ev["net"], "bias": ev["bias"],
            "extended": bool(ev["extended"]), "extended_reasons": "; ".join(ev["extended"]),
            "crashed": bool(ev["crashed"]), "crashed_reasons": "; ".join(ev["crashed"]),
            "patterns": "; ".join([p[0] for p in ev["patterns"]] + [chart_label(p) for p in ev["chart"]]),
            "chart_patterns": "; ".join(chart_label(p) for p in ev["chart"]),
            "bullish_reasons": " | ".join(r[3] for r in ev["reasons"] if r[0] == "bull"),
            "bearish_reasons": " | ".join(r[3] for r in ev["reasons"] if r[0] == "bear"),
            "notes": " | ".join(ev["info"]),
        })
    except Exception as exc:  # noqa: BLE001
        FAILED[sym] = f"analysis: {str(exc)[:150]}"

SIGNALS = pd.DataFrame(signals)
log(f"Analysed: {len(SIGNALS)} stocks")

# %%
# ---- Market context ------------------------------------------------------------------------

vix = INDEX_DATA["INDIA VIX"]["close"]
vix_last = float(vix.iloc[-1])
vix_state = ("Calm" if vix_last < 13 else "Normal" if vix_last < 18 else "Elevated" if vix_last < 25 else "Fear")
above50_pct = float((SIGNALS["close"] > SIGNALS["sma50"]).mean() * 100)
above200_pct = float((SIGNALS["close"] > SIGNALS["sma200"]).mean() * 100)
adv = int((SIGNALS["change_pct"] > 0).sum())
dec = int((SIGNALS["change_pct"] < 0).sum())

overview_rows = []
for name, df in INDEX_IND.items():
    ev = evaluate(df)
    x = df.iloc[-1]
    overview_rows.append({
        "run_date": RUN_DATE, "run_ts": RUN_TS.isoformat(), "index_name": name,
        "close": round(float(x["close"]), 2), "change_pct": round(pct(x["close"], df["close"].iloc[-2]), 2),
        "ret_1m": round(ev["ret_1m"], 2), "ret_3m": round(ev["ret_3m"], 2),
        "rsi": round(float(x["rsi"]), 1), "adx": round(float(x["adx"]), 1),
        "sma20": round(float(x["sma20"]), 2), "sma50": round(float(x["sma50"]), 2), "sma200": round(float(x["sma200"]), 2),
        "support_s1": round(ev["s1"], 2), "support_s2": round(ev["s2"], 2),
        "resistance_r1": round(ev["r1"], 2), "resistance_r2": round(ev["r2"], 2),
        "high_52w": round(float(x["hi52"]), 2), "low_52w": round(float(x["lo52"]), 2),
        "bull_score": ev["bull"], "bear_score": ev["bear"], "net_score": ev["net"], "bias": ev["bias"],
        "extended_reasons": "; ".join(ev["extended"]), "crashed_reasons": "; ".join(ev["crashed"]),
        "patterns": "; ".join(p[0] for p in ev["patterns"]),
        "bullish_reasons": " | ".join(r[3] for r in ev["reasons"] if r[0] == "bull"),
        "bearish_reasons": " | ".join(r[3] for r in ev["reasons"] if r[0] == "bear"),
        "notes": " | ".join(ev["info"]),
        "vix": round(vix_last, 2), "vix_state": vix_state,
        "breadth_above_50dma_pct": round(above50_pct, 1), "breadth_above_200dma_pct": round(above200_pct, 1),
        "advancers": adv, "decliners": dec,
    })
OVERVIEW = pd.DataFrame(overview_rows)
NIFTY_BIAS = OVERVIEW.loc[OVERVIEW["index_name"] == "NIFTY 50", "bias"].iloc[0]
log(f"Nifty bias: {NIFTY_BIAS}; VIX {vix_last:.1f} ({vix_state}); breadth >50DMA {above50_pct:.0f}%")

# %%
# ---- Picks ----------------------------------------------------------------------------------


def build_picks(side):
    if side == "long":
        pool = SIGNALS[(SIGNALS["bias"].isin(["Bullish", "Strong Bullish"])) & (~SIGNALS["extended"])]
    else:
        pool = SIGNALS[(SIGNALS["bias"].isin(["Bearish", "Strong Bearish"])) & (~SIGNALS["crashed"])]
    pool = pool[pool["traded_value_cr"] >= MIN_TRADED_VALUE_CR].copy()
    if side == "long":
        pool["room"] = -pool["pct_from_52w_high"].fillna(0)
        pool = pool.sort_values(["net_score", "room"], ascending=[False, False])
    else:
        pool = pool.sort_values("net_score", ascending=True)
    rows, fno = [], []
    limit = TOP_LONG if side == "long" else TOP_SHORT
    for _, s in pool.iterrows():
        if len(rows) >= limit:
            break
        df, ev = analysed[s["symbol"]]
        lv = trade_levels(df, ev, side)
        if lv["reward_risk"] < MIN_RR:
            SKIPPED.append({"run_date": RUN_DATE, "symbol": s["symbol"], "side": side.upper(),
                            "reason": f"Target within a realistic {MAX_TARGET_ATR}x ATR move gives only {lv['reward_risk']}R"})
            continue
        rank = len(rows) + 1
        want = "bull" if side == "long" else "bear"
        pattern_break = next((p["name"] for p in ev["chart"] if p["rule"] == "K" and p["direction"] == want
                              and p["status"] == "Breakout" and (p["sessions_ago"] or 0) <= 5), None)
        setup = ("Breakout" if ev["breakout"] else "Pullback to support" if ev["pullback"]
                 else "Bottom reversal" if ev["near_low"] and side == "long" else "Trend continuation")
        if pattern_break:
            setup = f"Breakout: {pattern_break}" if side == "long" else f"Breakdown: {pattern_break}"
        against = (side == "long" and "Bearish" in NIFTY_BIAS) or (side == "short" and "Bullish" in NIFTY_BIAS)
        why = [r[3] for r in sorted(ev["reasons"], key=lambda r: -r[2]) if r[0] == ("bull" if side == "long" else "bear")]
        risks = [r[3] for r in ev["reasons"] if r[0] == ("bear" if side == "long" else "bull")]
        rows.append({
            "run_date": RUN_DATE, "side": "LONG" if side == "long" else "SHORT", "rank": rank,
            "symbol": s["symbol"], "company": s["company"], "bias": s["bias"], "net_score": int(s["net_score"]),
            "setup": setup, "close": s["close"], **lv,
            "room_to_52w_high_pct": round(-s["pct_from_52w_high"], 2) if pd.notna(s["pct_from_52w_high"]) else None,
            "rsi": s["rsi"], "adx": s["adx"], "ret_1m": s["ret_1m"], "ret_3m": s["ret_3m"],
            "vol_ratio": s["vol_ratio"],
            "patterns": s["patterns"], "why": " | ".join(why[:8]), "risks": " | ".join(risks[:5]),
            "against_market": bool(against), "holding_period": "Swing: 1-4 weeks",
            "in_fno": bool(s["in_fno"]),
        })
        if s["in_fno"] and s["lot_size"]:
            idea = fno_idea(s["symbol"], int(s["lot_size"]), s["close"], lv, s["bias"], s["adx"], side)
            idea.update({"run_date": RUN_DATE, "rank": rank, "why": " | ".join(why[:5])})
            fno.append(idea)
    return rows, fno


SKIPPED = []
long_rows, long_fno = build_picks("long")
short_rows, short_fno = build_picks("short")


def momentum_leaders():
    """Rule M: stocks that failed rule G (already up) but whose uptrend is still strong."""
    pool = SIGNALS[(SIGNALS["extended"]) & (SIGNALS["bias"].isin(["Bullish", "Strong Bullish"]))
                   & (SIGNALS["traded_value_cr"] >= MIN_TRADED_VALUE_CR)]
    rows, fno = [], []
    for _, s in pool.sort_values("net_score", ascending=False).iterrows():
        if len(rows) >= TOP_MOMENTUM:
            break
        df, ev = analysed[s["symbol"]]
        x = df.iloc[-1]
        checks = {
            "above 20-DMA": x["close"] > x["sma20"],
            "ADX > 25 and rising": x["adx"] > 25 and ev["adx_rising"],
            "Supertrend green": df["supertrend"].iloc[-1] > 0,
            f"not more than {MOMENTUM_MAX_ABOVE_50DMA:.0f}% above 50-DMA": ev["above50"] <= MOMENTUM_MAX_ABOVE_50DMA,
            f"RSI <= {MOMENTUM_MAX_RSI:.0f}": x["rsi"] <= MOMENTUM_MAX_RSI,
            "volume backs the move": (pd.notna(ev["vol_trend"]) and ev["vol_trend"] > 1.0)
                                     or (ev["breakout"] and ev["vol_ratio"] >= 1.5),
            "no bearish reversal candle": not ev["bear_candle"],
        }
        failed = [k for k, ok in checks.items() if not ok]
        if failed:
            SKIPPED.append({"run_date": RUN_DATE, "symbol": s["symbol"], "side": "MOMENTUM",
                            "reason": "Already up and failed: " + ", ".join(failed)})
            continue
        support = max(float(x["ema9"]), float(x["sma20"]))
        entry = round(min(float(x["close"]), support * 1.005), 2)
        stop = round(min(float(x["sma20"]) * 0.99, entry - 1.5 * float(x["atr"])), 2)
        risk = entry - stop
        t1 = round(min(entry + 2 * risk, entry + MAX_TARGET_ATR * float(x["atr"])), 2)
        rr = round((t1 - entry) / risk, 2) if risk > 0 else 0
        if rr < MIN_RR:
            SKIPPED.append({"run_date": RUN_DATE, "symbol": s["symbol"], "side": "MOMENTUM",
                            "reason": f"Dip entry gives only {rr}R"})
            continue
        why = [r[3] for r in sorted(ev["reasons"], key=lambda r: -r[2]) if r[0] == "bull"]
        lv = {"entry": entry, "stop": stop, "target1": t1, "target2": round(entry + 3 * risk, 2),
              "risk_pct": round(risk / entry * 100, 2), "entry_style": "Buy on dip near", "reward_risk": rr}
        rank = len(rows) + 1
        rows.append({
            "run_date": RUN_DATE, "side": "MOMENTUM", "rank": rank, "symbol": s["symbol"], "company": s["company"],
            "bias": s["bias"], "net_score": int(s["net_score"]), "setup": "Momentum leader (already up, still strong)",
            "close": s["close"], **lv,
            "room_to_52w_high_pct": round(-s["pct_from_52w_high"], 2) if pd.notna(s["pct_from_52w_high"]) else None,
            "rsi": s["rsi"], "adx": s["adx"], "ret_1m": s["ret_1m"], "ret_3m": s["ret_3m"], "vol_ratio": s["vol_ratio"],
            "patterns": s["patterns"],
            "why": " | ".join(["Passed all momentum checks: " + ", ".join(checks)] + why[:7]),
            "risks": "Higher risk: already ran (" + s["extended_reasons"] + "). Buy only on a dip to support, never chase.",
            "against_market": "Bearish" in NIFTY_BIAS, "holding_period": "Swing: 1-3 weeks",
            "in_fno": bool(s["in_fno"]),
        })
        if s["in_fno"] and s["lot_size"]:
            idea = fno_idea(s["symbol"], int(s["lot_size"]), s["close"], lv, "Bullish", s["adx"], "long")
            idea.update({"run_date": RUN_DATE, "rank": rank, "why": "Momentum leader | " + " | ".join(why[:4]),
                         "notes": "Momentum leader: spread only, enter on a dip. " + idea["notes"]})
            fno.append(idea)
    return rows, fno


mom_rows, mom_fno = momentum_leaders()
long_fno = long_fno + mom_fno
PICKS = pd.DataFrame(long_rows + short_rows + mom_rows)


def baseline_picks():
    """Picks of the comparison scan: the last scan of the previous trading day, or today's first scan."""
    try:
        hist = spark.table("picks_history").select("run_id", "run_date", "side", "symbol").toPandas()  # noqa: F821
    except Exception:  # noqa: BLE001  (table does not exist on the very first run)
        return None, None
    if hist.empty:
        return None, None
    earlier = hist[hist["run_date"] < RUN_DATE]
    run_id = earlier["run_id"].max() if not earlier.empty else hist["run_id"].min()
    base = hist[hist["run_id"] == run_id]
    return set(zip(base["side"], base["symbol"])), str(run_id)


BASE_SET, BASE_RUN = baseline_picks()
if not PICKS.empty:
    PICKS["is_new"] = [BASE_SET is not None and (side, sym) not in BASE_SET
                       for side, sym in zip(PICKS["side"], PICKS["symbol"])]
    for row in long_rows + short_rows + mom_rows:
        row["is_new"] = BASE_SET is not None and (row["side"], row["symbol"]) not in BASE_SET
BASELINE_LABEL = (dt.datetime.strptime(BASE_RUN, "%Y%m%d%H%M%S").strftime("%d %b %H:%M") + " IST scan") if BASE_RUN else None
log(f"New picks vs {BASELINE_LABEL}: {int(PICKS['is_new'].sum()) if 'is_new' in PICKS else 0}")

# %%
# ---- Track record: when each pick was first suggested, and how every past pick did -------


def load_history():
    """Every pick ever suggested (picks_history) plus this scan's picks."""
    cols = ["run_id", "side", "symbol", "company", "setup", "entry_style", "close", "entry", "stop", "target1", "target2"]
    try:
        hist = spark.table("picks_history").toPandas()  # noqa: F821
    except Exception:  # noqa: BLE001  (no history yet on the very first run)
        hist = pd.DataFrame(columns=cols)
    frames = [f[[c for c in cols if c in f.columns]] for f in (hist, PICKS.assign(run_id=RUN_ID)) if not f.empty]
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame(columns=cols)


def run_time(run_id):
    return dt.datetime.strptime(str(run_id), "%Y%m%d%H%M%S").replace(tzinfo=IST)


HISTORY = load_history()
FIRST = (HISTORY.assign(run_id=HISTORY["run_id"].astype(str)).sort_values("run_id")
         .groupby(["side", "symbol"], as_index=False).first()) if not HISTORY.empty else pd.DataFrame()
FIRST_SEEN = {(r.side, r.symbol): run_time(r.run_id).isoformat() for r in FIRST.itertuples()} if not FIRST.empty else {}
# The scan's closing price when the idea was first suggested, so the app can show how far it has moved since.
FIRST_PRICE = ({(r.side, r.symbol): (None if pd.isna(r.close) else round(float(r.close), 2)) for r in FIRST.itertuples()}
               if not FIRST.empty and "close" in FIRST.columns else {})
for row in long_rows + short_rows + mom_rows:
    row["first_suggested"] = FIRST_SEEN.get((row["side"], row["symbol"]), RUN_TS.isoformat())
    row["first_price"] = FIRST_PRICE.get((row["side"], row["symbol"]), row.get("close"))
CURRENT_PICKS = set(zip(PICKS["side"], PICKS["symbol"])) if not PICKS.empty else set()


def grade(pick):
    """Grades one pick against the levels it was first given, using daily highs/lows since then.

    - "Buy above" / "Sell below" picks count only once price trades through the entry.
    - Stop and target touched on the same day counts as a stop (conservative).
    - After Target 1, the pick keeps running toward Target 2; a later stop does not undo Target 1.
    """
    side = "SHORT" if pick["side"] == "SHORT" else "LONG"
    sign = 1 if side == "LONG" else -1
    sym = pick["symbol"]
    suggested = run_time(pick["run_id"])
    entry, stop, t1, t2 = (float(pick[k]) for k in ("entry", "stop", "target1", "target2"))
    base = {
        "symbol": sym, "company": str(pick.get("company") or sym), "side": pick["side"], "setup": str(pick.get("setup") or ""),
        "suggested_at": suggested.isoformat(), "price_at_suggestion": float(pick.get("close") or entry),
        "entry": entry, "stop": stop, "target1": t1, "target2": t2,
        "target1_pct": round(sign * (t1 - entry) / entry * 100, 2),
        "still_suggested": (pick["side"], sym) in CURRENT_PICKS,
    }
    df = PRICES.get(sym)
    if df is None or df.empty:
        return {**base, "status": "No price data", "current": None, "change_since_suggestion_pct": None,
                "gain_from_entry_pct": None, "progress_to_t1_pct": None, "best_move_pct": None,
                "worst_move_pct": None, "result_pct": None, "closed_on": None, "days": 0}
    current = float(df["close"].iloc[-1])
    bars = df[df.index.date > suggested.date()]
    needs_trigger = str(pick.get("entry_style") or "").startswith(("Buy above", "Sell below"))
    triggered = not needs_trigger
    status, closed_on, best, worst = "Open", None, entry, entry
    for ts, b in bars.iterrows():
        hi, lo = float(b["high"]), float(b["low"])
        if not triggered:
            if (side == "LONG" and hi >= entry) or (side == "SHORT" and lo <= entry):
                triggered = True
            else:
                continue
        best = max(best, hi) if side == "LONG" else min(best, lo)
        worst = min(worst, lo) if side == "LONG" else max(worst, hi)
        stop_hit = lo <= stop if side == "LONG" else hi >= stop
        t1_hit = hi >= t1 if side == "LONG" else lo <= t1
        t2_hit = hi >= t2 if side == "LONG" else lo <= t2
        if status == "Open":
            if stop_hit:
                status, closed_on = "Stop hit", ts
                break
            if t2_hit:
                status, closed_on = "Target 2 hit", ts
                break
            if t1_hit:
                status, closed_on = "Target 1 hit", ts
        elif status == "Target 1 hit":
            if t2_hit:
                status, closed_on = "Target 2 hit", ts
                break
            if stop_hit:
                break
    if not triggered:
        status = "Not triggered"
    pct = lambda price: round(sign * (price - entry) / entry * 100, 2)  # noqa: E731
    exit_price = {"Stop hit": stop, "Target 1 hit": t1, "Target 2 hit": t2}.get(status, current)
    return {
        **base, "status": status, "current": round(current, 2),
        "change_since_suggestion_pct": round((current - base["price_at_suggestion"]) / base["price_at_suggestion"] * 100, 2),
        "gain_from_entry_pct": pct(current) if triggered else None,
        "progress_to_t1_pct": round((current - entry) / (t1 - entry) * 100, 1) if triggered and t1 != entry else None,
        "best_move_pct": pct(best) if triggered else None,
        "worst_move_pct": pct(worst) if triggered else None,
        "result_pct": pct(exit_price) if triggered else None,
        "closed_on": closed_on.date().isoformat() if closed_on is not None else None,
        "days": (RUN_TS - suggested).days,
    }


OUTCOMES = pd.DataFrame([grade(r) for r in FIRST.to_dict("records")]) if not FIRST.empty else pd.DataFrame()


def accuracy_summary(frame):
    if frame.empty:
        return {"tracked": 0, "triggered": 0, "closed": 0, "wins": 0, "target2": 0, "stops": 0, "open": 0,
                "not_triggered": 0, "hit_rate_pct": None, "avg_result_pct": None, "avg_win_pct": None, "avg_loss_pct": None}
    trig = frame[frame["status"].isin(["Open", "Target 1 hit", "Target 2 hit", "Stop hit"])]
    wins = frame[frame["status"].isin(["Target 1 hit", "Target 2 hit"])]
    stops = frame[frame["status"] == "Stop hit"]
    closed = len(wins) + len(stops)
    mean = lambda s: round(float(s.mean()), 2) if len(s) else None  # noqa: E731
    return {
        "tracked": int(len(frame)), "triggered": int(len(trig)), "closed": int(closed),
        "wins": int(len(wins)), "target2": int((frame["status"] == "Target 2 hit").sum()), "stops": int(len(stops)),
        "open": int((frame["status"] == "Open").sum()), "not_triggered": int((frame["status"] == "Not triggered").sum()),
        "hit_rate_pct": round(len(wins) / closed * 100, 1) if closed else None,
        "avg_result_pct": mean(trig["result_pct"].dropna()),
        "avg_win_pct": mean(wins["result_pct"].dropna()),
        "avg_loss_pct": mean(stops["result_pct"].dropna()),
    }


ACCURACY = {
    "generated_at": RUN_TS.isoformat(),
    "since": run_time(HISTORY["run_id"].astype(str).min()).isoformat() if not HISTORY.empty else RUN_TS.isoformat(),
    "summary": accuracy_summary(OUTCOMES),
    "by_side": {side: accuracy_summary(OUTCOMES[OUTCOMES["side"] == side]) for side in ("LONG", "MOMENTUM", "SHORT")}
    if not OUTCOMES.empty else {},
    "rows": OUTCOMES.sort_values("suggested_at", ascending=False).to_dict("records") if not OUTCOMES.empty else [],
}
log(f"Track record: {ACCURACY['summary']}")

# %%
# ---- Top picks history: the app's Top picks, stored every scan, graded since first suggestion --

TOP_MAX = 3
TOP_KEEP_DAYS = 45
TOP_FIELDS = ["symbol", "company", "sector", "setup", "top_score", "close", "entry", "entry_style", "stop",
              "target1", "target2", "reward_risk", "risk_pct", "bias", "net_score", "why"]


def load_sector_rows():
    try:
        with open("/lakehouse/default/Files/reports/sectors.json", encoding="utf-8") as fh:
            return json.load(fh).get("sectors") or []
    except Exception:  # noqa: BLE001  (sector notebook has not written yet)
        return []


SECTOR_ROWS = load_sector_rows()


def num(value, default):
    try:
        f = float(value)
    except (TypeError, ValueError):
        return default
    return default if math.isnan(f) else f


def truthy(value):
    return value is True or str(value).strip().lower() in ("true", "1")


def select_top_picks(picks):
    """Same gates and ranking as the app's Top picks (frontend lib/top-picks.ts), using the scan's close
    instead of the live price."""
    out = []
    for p in picks:
        if p.get("side") != "LONG" or p.get("bias") != "Strong Bullish" or truthy(p.get("against_market")):
            continue
        if num(p.get("reward_risk"), 0) < 1.8 or num(p.get("risk_pct"), 99) > 6 or not 45 <= num(p.get("rsi"), 0) <= 70:
            continue
        homes = sorted((s for s in SECTOR_ROWS if p["symbol"] in (s.get("member_symbols") or [])),
                       key=lambda s: -(s.get("score") or 0))
        sector = homes[0] if homes else {}
        outlook = str(sector.get("outlook") or "")
        if outlook.startswith("Under"):
            continue
        close = num(p.get("close"), None)
        if close is not None and (close >= num(p.get("target1"), 1e18) or close <= num(p.get("stop"), -1)):
            continue
        score = num(p.get("net_score"), 0)
        score += 3 if outlook.startswith("Strong") else 2 if outlook.startswith("Building") else 0
        vr = num(p.get("vol_ratio"), 0)
        score += 2 if vr >= 1.5 else 1 if vr >= 1 else 0
        score += 1 if str(p.get("setup") or "").startswith(("Breakout", "Pullback")) else 0
        score += 1 if num(p.get("room_to_52w_high_pct"), 0) >= 5 else 0
        score += 1 if truthy(p.get("in_fno")) else 0
        out.append({**p, "top_score": score, "sector": sector.get("name", "")})
    out.sort(key=lambda r: -r["top_score"])
    return out[:TOP_MAX]


def top_rows(picks, run_id):
    return [{"run_id": str(run_id), "run_ts": run_time(run_id).isoformat(), "rank": rank,
             **{k: p.get(k) for k in TOP_FIELDS}}
            for rank, p in enumerate(select_top_picks(picks), 1)]


TOP_NEW = pd.DataFrame(top_rows(long_rows, RUN_ID))
try:
    TOP_PAST = spark.table("top_picks_history").toPandas()  # noqa: F821
    TOP_BACKFILL = pd.DataFrame()
except Exception:  # noqa: BLE001  (first run: rebuild from every earlier scan's picks)
    try:
        past_picks = spark.table("picks_history").toPandas()  # noqa: F821
        TOP_BACKFILL = pd.DataFrame([row for run_id, grp in past_picks.groupby(past_picks["run_id"].astype(str))
                                     for row in top_rows(grp.to_dict("records"), run_id)])
    except Exception:  # noqa: BLE001
        TOP_BACKFILL = pd.DataFrame()
    TOP_PAST = TOP_BACKFILL
log(f"Top picks this scan: {', '.join(TOP_NEW['symbol']) if not TOP_NEW.empty else 'none'}; backfilled {len(TOP_BACKFILL)} rows")


def top_pick_report():
    frames = [f for f in (TOP_PAST, TOP_NEW) if not f.empty]
    if not frames:
        return {"generated_at": RUN_TS.isoformat(), "since": None, "rows": []}
    allp = pd.concat(frames, ignore_index=True)
    allp["run_id"] = allp["run_id"].astype(str)
    allp = allp.sort_values("run_id")
    cutoff = (RUN_TS - dt.timedelta(days=TOP_KEEP_DAYS)).strftime("%Y%m%d%H%M%S")
    current = set(TOP_NEW["symbol"]) if not TOP_NEW.empty else set()
    rows = []
    for sym, grp in allp.groupby("symbol"):
        first = grp.iloc[0].to_dict()
        if first["run_id"] < cutoff:
            continue
        try:
            g = grade({**first, "side": "LONG"})
        except Exception as exc:  # noqa: BLE001
            log(f"Top pick grade failed for {sym}: {str(exc)[:80]}")
            continue
        sig = SIGNALS[SIGNALS["symbol"] == sym]
        sig = sig.iloc[0].to_dict() if not sig.empty else {}
        rows.append({
            **g,
            "sector": str(first.get("sector") or ""), "entry_style": str(first.get("entry_style") or ""),
            "reasons": [w for w in str(first.get("why") or "").split(" | ") if w and w != "None"][:3],
            "first_suggested_at": g["suggested_at"], "last_suggested_at": run_time(grp["run_id"].iloc[-1]).isoformat(),
            "times_suggested": int(grp["run_id"].nunique()),
            "days_suggested": int(grp["run_id"].str[:8].nunique()),
            "still_top_pick": sym in current,
            "bias_now": sig.get("bias"), "score_now": sig.get("net_score"), "rsi_now": sig.get("rsi"),
            "stretched_now": sig.get("extended_reasons") or "",
        })
    rows.sort(key=lambda r: r["first_suggested_at"], reverse=True)
    return {"generated_at": RUN_TS.isoformat(), "since": run_time(allp["run_id"].iloc[0]).isoformat(), "rows": rows}


TOP_PICKS = top_pick_report()
log(f"Top picks history: {len(TOP_PICKS['rows'])} stocks since {TOP_PICKS['since']}")

nifty_df, nifty_ev = INDEX_IND["NIFTY 50"], evaluate(INDEX_IND["NIFTY 50"])
fno_rows = long_fno + short_fno
nifty_blocked = (("Bullish" in nifty_ev["bias"] and bool(nifty_ev["extended"]))
                 or ("Bearish" in nifty_ev["bias"] and bool(nifty_ev["crashed"])))
if nifty_blocked:
    why_wait = ", ".join(nifty_ev["extended"] or nifty_ev["crashed"])
    x_n = nifty_df.iloc[-1]
    if "Bullish" in nifty_ev["bias"]:
        plan = (f"Trend is {nifty_ev['bias'].lower()} but {why_wait}. Re-look for a bull call spread if Nifty "
                f"pulls back and holds the 20-DMA ({x_n['sma20']:.0f}) or S1 ({nifty_ev['s1']:.0f}).")
    else:
        plan = (f"Trend is {nifty_ev['bias'].lower()} but {why_wait}. Re-look for a bear put spread on a bounce "
                f"that fails at the 20-DMA ({x_n['sma20']:.0f}).")
    fno_rows.insert(0, {
        "symbol": "NIFTY", "view": nifty_ev["bias"], "strategy": "No fresh trade - wait for pullback",
        "legs": plan, "expiry": EXPIRY.isoformat(), "lot_size": FNO_INDICES.get("NIFTY", {}).get("lot", 0),
        "atm_strike": None, "far_strike": None, "strike_step": 50,
        "underlying_entry": None, "underlying_stop": None, "underlying_target": None,
        "exit_rule": "", "premium": "", "notes": "Index failed the 'already grown' filter (rule G).",
        "run_date": RUN_DATE, "rank": 0,
        "why": " | ".join(r[3] for r in nifty_ev["reasons"] if r[0] == "bull")[:900],
    })
elif nifty_ev["bias"] != "Neutral":
    nside = "long" if "Bullish" in nifty_ev["bias"] else "short"
    nlv = trade_levels(nifty_df, nifty_ev, nside)
    nidea = fno_idea("NIFTY", FNO_INDICES.get("NIFTY", {}).get("lot", 0), float(nifty_df["close"].iloc[-1]),
                     nlv, nifty_ev["bias"], float(nifty_df["adx"].iloc[-1]), nside)
    nidea.update({"strike_step": 50, "atm_strike": round_strike(float(nifty_df["close"].iloc[-1]), 50),
                  "run_date": RUN_DATE, "rank": 0,
                  "why": " | ".join(r[3] for r in nifty_ev["reasons"] if r[0] == ("bull" if nside == "long" else "bear"))[:900]})
    fno_rows.insert(0, nidea)
FNO = pd.DataFrame(fno_rows)
log(f"Picks: {len(long_rows)} long, {len(short_rows)} short, {len(mom_rows)} momentum; F&O ideas: {len(FNO)}")

# %%
# ---- News (free RSS) ------------------------------------------------------------------------

POS = {"surge", "jumps", "rally", "gains", "record", "beats", "upgrade", "buy", "profit rises", "growth", "order win",
       "wins", "bullish", "outperform", "raises", "strong", "soars", "approval", "expansion", "dividend"}
NEG = {"falls", "slumps", "plunge", "drop", "downgrade", "sell", "loss", "miss", "probe", "penalty", "fraud",
       "bearish", "underperform", "cuts", "weak", "crash", "resigns", "default", "ban", "raid", "tumbles"}


def sentiment(title):
    t = title.lower()
    p = sum(w in t for w in POS)
    n = sum(w in t for w in NEG)
    return "Positive" if p > n else "Negative" if n > p else "Neutral"


def parse_rss(url, scope, symbol="", limit=10):
    items = []
    try:
        root = ET.fromstring(http_get(url, timeout=15, tries=2).content)
        for it in root.iter("item"):
            title = html.unescape((it.findtext("title") or "").strip())
            if not title:
                continue
            source = it.findtext("source") or re.sub(r"^https?://(www\.)?([^/]+).*$", r"\2", url)
            items.append({
                "run_date": RUN_DATE, "scope": scope, "symbol": symbol, "title": title[:400],
                "source": source[:120], "link": (it.findtext("link") or "")[:600],
                "published": (it.findtext("pubDate") or "")[:60], "sentiment": sentiment(title),
            })
            if len(items) >= limit:
                break
    except Exception as exc:  # noqa: BLE001
        log(f"News feed failed ({scope} {symbol}): {str(exc)[:100]}")
    return items


news = []
news += parse_rss("https://economictimes.indiatimes.com/markets/stocks/rssfeeds/2146842.cms", "market", limit=15)
news += parse_rss("https://www.moneycontrol.com/rss/marketreports.xml", "market", limit=10)
news += parse_rss("https://news.google.com/rss/search?q=Nifty+50+when:1d&hl=en-IN&gl=IN&ceid=IN:en", "market", "NIFTY", 10)
for _, p in PICKS.iterrows():
    q = quote(f"{p['company']} share when:7d")
    news += parse_rss(f"https://news.google.com/rss/search?q={q}&hl=en-IN&gl=IN&ceid=IN:en", "stock", p["symbol"], 5)
NEWS = pd.DataFrame(news)
log(f"News: {len(NEWS)} headlines")

# %%
# ---- Write to the Lakehouse --------------------------------------------------------------

RUN_LOG = pd.DataFrame([{
    "run_id": RUN_ID, "run_date": RUN_DATE, "run_ts": RUN_TS.isoformat(),
    "universe": len(UNIVERSE), "prices_ok": len(PRICES), "analysed": len(SIGNALS),
    "failed": len(FAILED), "failed_symbols": "; ".join(f"{k}: {v}" for k, v in list(FAILED.items())[:40])[:3500],
    "long_picks": len(long_rows), "short_picks": len(short_rows), "momentum_picks": len(mom_rows), "fno_ideas": len(FNO), "news": len(NEWS),
    "nifty_bias": NIFTY_BIAS, "expiry": EXPIRY.isoformat(),
    "duration_s": round(time.time() - STARTED, 1), "status": "ok", "log": " || ".join(LOG)[:3500],
}])


def to_table(pdf, name, mode="overwrite"):
    if pdf.empty:
        log(f"{name}: no rows")
        return
    clean = pdf.copy()
    for col in clean.columns:
        if clean[col].dtype == object:
            clean[col] = clean[col].astype(str).where(clean[col].notna(), None)
    sdf = spark.createDataFrame(clean)  # noqa: F821 (provided by the Fabric runtime)
    writer = sdf.write.format("delta").mode(mode)
    if mode == "overwrite":
        writer = writer.option("overwriteSchema", "true")
    else:
        writer = writer.option("mergeSchema", "true")
    writer.saveAsTable(name)
    log(f"{name}: {len(pdf)} rows ({mode})")


def refresh_sql_endpoint():
    """Ask Fabric to sync the lakehouse SQL analytics endpoint with the tables just written.

    The StockKing Data Agent reads through that endpoint, and its automatic sync can lag by hours
    (on 3 Dec 2026 it still showed 16 Nov data). Failing here never fails the scan."""
    try:
        import sempy.fabric as fabric  # Semantic Link, preinstalled in the Fabric Spark runtime
        client = fabric.FabricRestClient()
        ws, lh = fabric.get_workspace_id(), fabric.get_lakehouse_id()
        props = client.get(f"v1/workspaces/{ws}/lakehouses/{lh}").json()["properties"]["sqlEndpointProperties"]
        url = f"v1/workspaces/{ws}/sqlEndpoints/{props['id']}/refreshMetadata"
        try:
            res = client.post(url, json={}, lro_wait=True)
        except TypeError:  # older Semantic Link without lro_wait
            res = client.post(url, json={})
        log(f"SQL endpoint refresh: HTTP {res.status_code}")
    except Exception as exc:  # noqa: BLE001
        log(f"SQL endpoint refresh skipped: {str(exc)[:150]}")


to_table(OVERVIEW, "nifty_overview")
to_table(SIGNALS, "stock_signals")
to_table(PICKS, "daily_picks")
to_table(FNO, "fno_ideas")
to_table(NEWS, "market_news")
to_table(pd.DataFrame(SKIPPED), "skipped_picks")
to_table(RUN_LOG, "run_log", mode="append")
if not PICKS.empty:
    to_table(PICKS.assign(run_id=RUN_ID), "picks_history", mode="append")
to_table(OUTCOMES, "pick_outcomes")
if not TOP_BACKFILL.empty:
    to_table(pd.concat([TOP_BACKFILL, TOP_NEW], ignore_index=True), "top_picks_history", mode="append")
elif not TOP_NEW.empty:
    to_table(TOP_NEW, "top_picks_history", mode="append")
refresh_sql_endpoint()
if PATTERN_ERRORS:
    log(f"Pattern detector errors: {PATTERN_ERRORS}")

# Dated Excel report + a small JSON summary in Files/reports
report_dir = "/lakehouse/default/Files/reports"
os.makedirs(report_dir, exist_ok=True)
xlsx_path = f"{report_dir}/stocking_{RUN_DATE}.xlsx"
with pd.ExcelWriter(xlsx_path, engine="openpyxl") as xw:
    OVERVIEW.to_excel(xw, sheet_name="Nifty overview", index=False)
    PICKS.to_excel(xw, sheet_name="Picks", index=False)
    FNO.to_excel(xw, sheet_name="F&O ideas", index=False)
    SIGNALS.sort_values("net_score", ascending=False).to_excel(xw, sheet_name="All signals", index=False)
    NEWS.to_excel(xw, sheet_name="News", index=False)
summary = {
    "run_ts": RUN_TS.isoformat(), "nifty": overview_rows, "picks": long_rows + short_rows + mom_rows,
    "skipped": SKIPPED,
    "fno": fno_rows, "run_log": RUN_LOG.iloc[0].to_dict(), "excel": xlsx_path,
}
summary["news"] = news[:80]
summary["baseline"] = BASELINE_LABEL
summary["skipped"] = SKIPPED


def clean_json(value):
    """NaN/inf are not valid JSON; the app reads this file, so turn them into null."""
    if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
        return None
    if isinstance(value, (np.floating,)):
        return clean_json(float(value))
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if isinstance(value, dict):
        return {k: clean_json(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [clean_json(v) for v in value]
    return value


with open(f"{report_dir}/latest.json", "w", encoding="utf-8") as fh:
    json.dump(clean_json(summary), fh, default=str, indent=1, allow_nan=False)
with open(f"{report_dir}/accuracy.json", "w", encoding="utf-8") as fh:
    json.dump(clean_json(ACCURACY), fh, default=str, indent=1, allow_nan=False)
with open(f"{report_dir}/top_picks.json", "w", encoding="utf-8") as fh:
    json.dump(clean_json(TOP_PICKS), fh, default=str, indent=1, allow_nan=False)
log(f"Report written: {xlsx_path}")
print(json.dumps(RUN_LOG.iloc[0].to_dict(), default=str, indent=1))
