-- StockKing Data Agent: example queries (question -> SQL), all run and checked on the stockking_lh SQL endpoint.
-- Format: a "-- Q:" line with the question, then the SQL ending in ";;". Paste each pair into
-- Data agent > stockking_lh > Example queries. verify-queries.cjs runs every one of them.

-- Q: What are today's top picks?
SELECT [rank], symbol, company, sector, setup, [close], entry_style, entry, stop, target1, target2, reward_risk, risk_pct, top_score
FROM dbo.top_picks_history
WHERE run_id = (SELECT MAX(run_id) FROM dbo.top_picks_history)
ORDER BY [rank];;

-- Q: Show the fresh long ideas from the latest scan
SELECT [rank], symbol, company, setup, [close], entry_style, entry, stop, target1, target2, reward_risk, risk_pct, is_new, against_market
FROM dbo.daily_picks
WHERE side = 'LONG'
ORDER BY [rank];;

-- Q: Which momentum leaders are there today?
SELECT [rank], symbol, company, setup, [close], entry_style, entry, stop, target1, reward_risk, rsi, adx, ret_1m
FROM dbo.daily_picks
WHERE side = 'MOMENTUM'
ORDER BY [rank];;

-- Q: What are the short ideas?
SELECT [rank], symbol, company, setup, [close], entry_style, entry, stop, target1, target2, reward_risk
FROM dbo.daily_picks
WHERE side = 'SHORT'
ORDER BY [rank];;

-- Q: How many ideas are there in each list today?
SELECT side, COUNT(*) AS ideas, SUM(CASE WHEN is_new = 1 THEN 1 ELSE 0 END) AS new_ideas
FROM dbo.daily_picks
GROUP BY side
ORDER BY side;;

-- Q: Which ideas are new in the latest scan?
SELECT side, [rank], symbol, company, setup, entry, stop, target1
FROM dbo.daily_picks
WHERE is_new = 1
ORDER BY side, [rank];;

-- Q: How is the Nifty doing today?
SELECT index_name, [close], change_pct, ret_1m, rsi, bias, net_score, support_s1, resistance_r1, vix, vix_state,
       breadth_above_50dma_pct, breadth_above_200dma_pct, advancers, decliners, run_ts
FROM dbo.nifty_overview
WHERE index_name = 'NIFTY 50';;

-- Q: What is India VIX and market breadth?
SELECT TOP 1 vix, vix_state, breadth_above_50dma_pct, breadth_above_200dma_pct, advancers, decliners, run_ts
FROM dbo.nifty_overview
WHERE index_name = 'NIFTY 50';;

-- Q: What does StockKing say about RELIANCE?
SELECT exchange, symbol, company, industry, [close], change_pct, bias, net_score, verdict, results_sentiment, patterns, swing_setups, run_date
FROM (
  SELECT * FROM dbo.stock_profiles_part1 UNION ALL
  SELECT * FROM dbo.stock_profiles_part2 UNION ALL
  SELECT * FROM dbo.stock_profiles_part3 UNION ALL
  SELECT * FROM dbo.stock_profiles_part4
) AS p
WHERE p.symbol = 'RELIANCE';;

-- Q: What does StockKing say about Waaree Energies?
SELECT exchange, symbol, company, industry, [close], change_pct, bias, net_score, verdict, results_sentiment, patterns, run_date
FROM (
  SELECT * FROM dbo.stock_profiles_part1 UNION ALL
  SELECT * FROM dbo.stock_profiles_part2 UNION ALL
  SELECT * FROM dbo.stock_profiles_part3 UNION ALL
  SELECT * FROM dbo.stock_profiles_part4
) AS p
WHERE (UPPER(p.company) LIKE '%WAAREE%' AND UPPER(p.company) LIKE '%ENERG%')
   OR UPPER(p.symbol) LIKE 'WAAREEEN%';;

-- Q: Find all stocks with Tata in the name
SELECT exchange, symbol, company, [close], bias, verdict
FROM (
  SELECT * FROM dbo.stock_profiles_part1 UNION ALL
  SELECT * FROM dbo.stock_profiles_part2 UNION ALL
  SELECT * FROM dbo.stock_profiles_part3 UNION ALL
  SELECT * FROM dbo.stock_profiles_part4
) AS p
WHERE UPPER(p.company) LIKE '%TATA%'
ORDER BY p.exchange DESC, p.symbol;;

-- Q: Show the technical signals for HDFCBANK
SELECT symbol, company, industry, [close], change_pct, ret_1w, ret_1m, ret_3m, rsi, adx, macd, atr, sma20, sma50, sma200,
       high_52w, low_52w, pct_from_52w_high, bull_score, bear_score, net_score, bias, extended, extended_reasons,
       patterns, bullish_reasons, bearish_reasons, in_fno, lot_size, run_date
FROM dbo.stock_signals
WHERE symbol = 'HDFCBANK';;

-- Q: Which stocks have a Buy verdict in the stock lookup?
SELECT exchange, symbol, company, industry, [close], change_pct, bias, net_score, verdict, results_sentiment
FROM (
  SELECT * FROM dbo.stock_profiles_part1 UNION ALL
  SELECT * FROM dbo.stock_profiles_part2 UNION ALL
  SELECT * FROM dbo.stock_profiles_part3 UNION ALL
  SELECT * FROM dbo.stock_profiles_part4
) AS p
WHERE p.verdict = 'Buy'
ORDER BY p.net_score DESC, p.symbol;;

-- Q: How many stocks are in each verdict on NSE?
SELECT verdict, COUNT(*) AS stocks
FROM (
  SELECT * FROM dbo.stock_profiles_part1 UNION ALL
  SELECT * FROM dbo.stock_profiles_part2 UNION ALL
  SELECT * FROM dbo.stock_profiles_part3 UNION ALL
  SELECT * FROM dbo.stock_profiles_part4
) AS p
WHERE p.exchange = 'NSE'
GROUP BY verdict
ORDER BY stocks DESC;;

-- Q: Which F&O stocks are Strong Bullish today?
SELECT symbol, company, [close], change_pct, net_score, rsi, adx, lot_size
FROM dbo.stock_signals
WHERE in_fno = 1 AND bias = 'Strong Bullish'
ORDER BY net_score DESC, symbol;;

-- Q: What are the F&O ideas?
SELECT [rank], symbol, [view], strategy, legs, expiry, lot_size, atm_strike, far_strike, underlying_entry, underlying_stop, underlying_target, exit_rule
FROM dbo.fno_ideas
ORDER BY [rank];;

-- Q: Show the bull call spread ideas
SELECT [rank], symbol, strategy, legs, expiry, lot_size, atm_strike, far_strike, underlying_target
FROM dbo.fno_ideas
WHERE strategy LIKE '%Bull Call Spread%'
ORDER BY [rank];;

-- Q: Which sectors look strongest?
SELECT name, [index], score, outlook, bias, [close], change_pct, ret_1w, ret_1m, rs_1m, above_20dma, measured
FROM dbo.sector_outlook
ORDER BY score DESC, name;;

-- Q: Which sectors are under pressure?
SELECT name, score, outlook, change_pct, ret_1m, why
FROM dbo.sector_outlook
WHERE outlook = 'Under pressure'
ORDER BY score;;

-- Q: How are Tata Gold and Tata Silver ETFs doing?
SELECT symbol, name, metal, [close], change_pct, ret_1m, ret_1y, bias, score, entry_style, entry, stop, target1, stretched
FROM dbo.metal_etfs
WHERE tata = 1
ORDER BY metal;;

-- Q: Show all gold ETFs
SELECT symbol, name, tata, [close], change_pct, ret_1m, ret_1y, bias, score
FROM dbo.metal_etfs
WHERE metal = 'Gold'
ORDER BY score DESC, symbol;;

-- Q: What is the track record / hit rate?
SELECT COUNT(*) AS tracked,
       SUM(CASE WHEN status IN ('Open','Target 1 hit','Target 2 hit','Stop hit') THEN 1 ELSE 0 END) AS triggered,
       SUM(CASE WHEN status IN ('Target 1 hit','Target 2 hit') THEN 1 ELSE 0 END) AS wins,
       SUM(CASE WHEN status = 'Target 2 hit' THEN 1 ELSE 0 END) AS target2,
       SUM(CASE WHEN status = 'Stop hit' THEN 1 ELSE 0 END) AS stops,
       SUM(CASE WHEN status = 'Open' THEN 1 ELSE 0 END) AS open_ideas,
       SUM(CASE WHEN status = 'Not triggered' THEN 1 ELSE 0 END) AS not_triggered,
       CAST(ROUND(100.0 * SUM(CASE WHEN status IN ('Target 1 hit','Target 2 hit') THEN 1 ELSE 0 END)
            / NULLIF(SUM(CASE WHEN status IN ('Target 1 hit','Target 2 hit','Stop hit') THEN 1 ELSE 0 END), 0), 1) AS DECIMAL(5,1)) AS hit_rate_pct,
       CAST(ROUND(AVG(CASE WHEN status IN ('Open','Target 1 hit','Target 2 hit','Stop hit') THEN result_pct END), 2) AS DECIMAL(9,2)) AS avg_result_pct
FROM dbo.pick_outcomes;;

-- Q: What is the hit rate for each side?
SELECT side,
       SUM(CASE WHEN status IN ('Target 1 hit','Target 2 hit') THEN 1 ELSE 0 END) AS wins,
       SUM(CASE WHEN status = 'Stop hit' THEN 1 ELSE 0 END) AS stops,
       SUM(CASE WHEN status = 'Open' THEN 1 ELSE 0 END) AS open_ideas,
       CAST(ROUND(100.0 * SUM(CASE WHEN status IN ('Target 1 hit','Target 2 hit') THEN 1 ELSE 0 END)
            / NULLIF(SUM(CASE WHEN status IN ('Target 1 hit','Target 2 hit','Stop hit') THEN 1 ELSE 0 END), 0), 1) AS DECIMAL(5,1)) AS hit_rate_pct
FROM dbo.pick_outcomes
GROUP BY side
ORDER BY side;;

-- Q: When was HAL first suggested and at what price?
SELECT symbol, company, side, setup, suggested_at AS first_suggested_at, price_at_suggestion AS first_price,
       [current], change_since_suggestion_pct, days, status, still_suggested, entry, stop, target1
FROM dbo.pick_outcomes
WHERE UPPER(symbol) = 'HAL';;

-- Q: For today's ideas, when was each first suggested and how much has it moved since?
SELECT d.side, d.[rank], d.symbol, d.company, o.suggested_at AS first_suggested_at, o.price_at_suggestion AS first_price,
       d.[close] AS close_now, o.change_since_suggestion_pct, o.days, o.status
FROM dbo.daily_picks AS d
LEFT JOIN dbo.pick_outcomes AS o ON o.symbol = d.symbol AND o.side = d.side
ORDER BY d.side, d.[rank];;

-- Q: Which ideas hit their target?
SELECT symbol, company, side, setup, suggested_at, entry, target1, target2, status, result_pct, closed_on, days
FROM dbo.pick_outcomes
WHERE status IN ('Target 1 hit','Target 2 hit')
ORDER BY closed_on DESC, symbol;;

-- Q: Which ideas hit their stop-loss?
SELECT symbol, company, side, setup, suggested_at, entry, stop, result_pct, closed_on, days
FROM dbo.pick_outcomes
WHERE status = 'Stop hit'
ORDER BY closed_on DESC, symbol;;

-- Q: What were the top picks on 1 December 2026?
SELECT [rank], symbol, company, sector, setup, [close], entry, stop, target1, run_ts
FROM dbo.top_picks_history
WHERE run_id = (SELECT MAX(run_id) FROM dbo.top_picks_history WHERE LEFT(run_ts, 10) = '2026-12-01')
ORDER BY [rank];;

-- Q: How many times has CIPLA been a top pick?
SELECT symbol, COUNT(DISTINCT LEFT(run_ts, 10)) AS days_as_top_pick, COUNT(*) AS scans_as_top_pick,
       MIN(run_ts) AS first_seen, MAX(run_ts) AS last_seen
FROM dbo.top_picks_history
WHERE symbol = 'CIPLA'
GROUP BY symbol;;

-- Q: What were the long ideas at the end of 2 December 2026?
SELECT [rank], symbol, company, setup, [close], entry, stop, target1, reward_risk
FROM dbo.picks_history
WHERE side = 'LONG'
  AND run_id = (SELECT MAX(run_id) FROM dbo.picks_history WHERE run_date = '2026-12-02')
ORDER BY [rank];;

-- Q: Latest news about my picks
SELECT TOP 10 symbol, title, source, sentiment, published, link
FROM dbo.market_news
WHERE scope = 'stock'
ORDER BY DATEADD(minute, CASE WHEN published LIKE '%GMT' THEN 330 ELSE 0 END,
                 TRY_CONVERT(datetime2, SUBSTRING(published, 6, 20), 106)) DESC;;

-- Q: Is there any negative news?
SELECT symbol, scope, title, source, published
FROM dbo.market_news
WHERE sentiment = 'Negative'
ORDER BY DATEADD(minute, CASE WHEN published LIKE '%GMT' THEN 330 ELSE 0 END,
                 TRY_CONVERT(datetime2, SUBSTRING(published, 6, 20), 106)) DESC;;

-- Q: Why was a stock skipped from the ideas?
SELECT symbol, side, reason, run_date
FROM dbo.skipped_picks
ORDER BY side, symbol;;

-- Q: When was the data last refreshed?
SELECT TOP 1 run_id, run_ts, status, analysed, long_picks, momentum_picks, short_picks, fno_ideas, news, nifty_bias, expiry, duration_s
FROM dbo.run_log
ORDER BY run_ts DESC;;

-- Q: How many scans ran each day?
SELECT run_date, COUNT(*) AS scans, SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok_scans
FROM dbo.run_log
GROUP BY run_date
ORDER BY run_date DESC;;
