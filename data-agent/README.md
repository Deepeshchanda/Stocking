# StockKing Data Agent

A Fabric data agent that answers plain-English questions about StockKing (top picks, ideas, F&O, sectors, gold and silver, stock lookup, news and track record) from the `stockking_lh` lakehouse, with the same numbers the app shows.

| File | What it is |
|---|---|
| `agent_instructions.md` | Paste into **Agent instructions** |
| `datasource_instructions.md` | Paste into the lakehouse's **Data source instructions** |
| `example_queries.sql` | 31 question → SQL pairs for **Example queries**, all tested on the real data |
| `verify-queries.cjs` | Re-runs every example query and reports rows, empties and errors |

## Where it lives

The agent is created and **published**: **StockKing Data Agent** in the **Data Agent 001** workspace, **Deepesh** folder (paid capacity, East US 2), next to `stockking_lh`, the 7 notebooks and the StockKing app. It was built from these files through the Fabric REST API, so its instructions, data source instructions, 16 tables and 31 example queries match this folder exactly. The app's 🤖 Ask tab calls it through the `askStockKing` function (MCP endpoint, app identity; see `packages/functions/src/data-agent.ts`).

The steps below are for recreating it by hand, for example in another workspace.

## Before you start

1. **Paid capacity.** Fabric does not allow data agents on trial capacity, and the StockKing workspace is on a trial (FTL64). Creating the agent there fails with `UnsupportedCapacitySKU`. Either:
   - assign the workspace to an **F2 or larger** capacity (Workspace settings → License info → Edit), or
   - create the agent in another workspace on F2+ and add `stockking_lh` from the OneLake catalog. The steps are the same.
2. **Tenant settings** (Fabric admin portal → Tenant settings), all **Enabled**:
   - *Users can create and share Data agent item types*
   - *Users can use Copilot and other features powered by Azure OpenAI*
   - *Data sent to Azure OpenAI can be processed outside your capacity's geographic region…* (only if your capacity is outside the US/EU)
3. **Keep the SQL endpoint in sync.** The agent reads through the lakehouse SQL analytics endpoint. On 3 Dec 2026 it was still showing 16 Nov data and 9 tables were missing until a metadata refresh was forced. If it lags, the agent answers from old data. Before testing (and whenever answers look old), open **stockking_lh → SQL analytics endpoint → Refresh** (the circular arrow on the ribbon). Check with: `SELECT MAX(run_date) FROM dbo.run_log` (this should be today's scan date).

## Create the agent (exact steps)

1. Open the StockKing workspace → open the folder that contains `stockking_lh` and the notebooks → **+ New item** → **Data agent**.
2. Name: `StockKing Data Agent` → **Create**.
3. **Add a data source** → OneLake catalog → choose **stockking_lh** (Lakehouse) → **Add**.
4. In the Explorer pane, expand `stockking_lh` → `dbo` → Tables and **tick these 16 tables**:
   `daily_picks`, `fno_ideas`, `market_news`, `metal_etfs`, `nifty_overview`, `pick_outcomes`, `picks_history`, `run_log`, `sector_outlook`, `skipped_picks`, `stock_profiles_part1`, `stock_profiles_part2`, `stock_profiles_part3`, `stock_profiles_part4`, `stock_signals`, `top_picks_history`.
   **Leave `stock_profiles` unticked.** It is an old copy (last written 26 Nov) and would give wrong lookup answers.
5. Ribbon → **Agent instructions** → paste all of `agent_instructions.md` → close.
6. Hover `stockking_lh` in Explorer → **…** → **Data source instructions** → paste all of `datasource_instructions.md` → close.
7. Same menu → **Example queries** → for each block in `example_queries.sql`, **Add**: paste the `-- Q:` text (without `-- Q:`) as the question and the SQL under it (without the trailing `;;`) as the query. Add all 31.
8. Test with the questions below, then **Publish** (add a description such as "Ask about StockKing picks, signals, sectors, metals, news and track record").
9. Share it: **Share** → add people. They need at least **Read** on `stockking_lh` (or ReadData on the SQL endpoint) to get answers.

## Test questions and the answers they should give

Answers from the 3 Dec 2026, 4:00 pm IST scan. After a new scan, use `node data-agent/verify-queries.cjs --rows` to get the current expected answers.

| Ask | Should answer |
|---|---|
| What are today's top picks? | 1. CIPLA, 2. DRREDDY, 3. AUROPHARMA (all Pharma). CIPLA: Buy near Rs 1464, stop 1406.12, target 1579.76 |
| What is the track record? | 197 tracked, 13 wins (1 reached Target 2), 34 stops, 140 open, 9 not triggered, **hit rate 27.7%**, average result 1.06% |
| Hit rate by side? | LONG 25.8%, MOMENTUM 62.5%, SHORT 0% |
| How is the Nifty doing? | NIFTY 50 25,648.5 (-0.08%), Strong Bullish, VIX 15.31 Normal, 67.9% above 50-DMA |
| What does StockKing say about RELIANCE? | NSE, close 1335.7, Neutral, net score 1, verdict "Wait, no clear edge", results Positive |
| Which sectors are under pressure? | Metals (score -14) |
| How is Tata Gold doing? | TATAGOLD, Bearish, score -7 |

These match the app's own files (`Files/reports/accuracy.json`, `latest.json`) for that scan.

## Re-checking after changes

```bash
az login                                   # account with access to the workspace
node data-agent/verify-queries.cjs         # summary: expect "0 empty, 0 errors"
node data-agent/verify-queries.cjs --rows  # every row, to compare with the agent's answers
```

If you rename a column or table in the notebooks, update `datasource_instructions.md`, the matching example queries, and the agent's copies of both.
