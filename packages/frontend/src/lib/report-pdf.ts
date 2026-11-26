import { jsPDF } from 'jspdf';
import autoTable, { type CellHookData, type RowInput, type UserOptions } from 'jspdf-autotable';
import type { AppFunctionsSchema } from '@rayfin-app/functions/types';

import type { LiveMap } from '@/lib/live-quotes';
import { selectTopPicks } from '@/lib/top-picks';

type Screener = AppFunctionsSchema['getScreener']['output'];
type Accuracy = AppFunctionsSchema['getAccuracy']['output'];
type RGB = [number, number, number];

/** Rows shown per category, so the PDF stays a short, readable brief. */
const TOP_N = 10;

// The built-in PDF fonts only cover Latin-1, so symbols are spelled out and emoji dropped.
const clean = (text: string | null | undefined): string =>
  (text ?? '')
    .replace(/₹/g, 'Rs ')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/×/g, 'x')
    .replace(/▲/g, 'up')
    .replace(/▼/g, 'down')
    .replace(/→/g, '->')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

const num = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined ? '-' : v.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const rs = (v: number | null | undefined, digits = 2) => (v === null || v === undefined ? '-' : `Rs ${num(v, digits)}`);
const pc = (v: number | null | undefined, digits = 1) => (v === null || v === undefined ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`);
const move = (from: number | null, to: number | null) => (from === null || to === null || from === 0 ? null : ((to - from) / from) * 100);
const ist = (iso: string | null, withTime = true) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return withTime
    ? d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST'
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
};

// Palette mirrors the app: violet brand, lime accent, green/red for moves.
const BRAND: RGB = [109, 40, 217];
const BRAND_DARK: RGB = [76, 29, 149];
const BRAND_SOFT: RGB = [243, 239, 255];
const LIME: RGB = [217, 249, 157];
const INK: RGB = [24, 24, 32];
const MUTED: RGB = [110, 110, 122];
const LINE: RGB = [226, 224, 236];
const GREEN: RGB = [21, 128, 61];
const RED: RGB = [190, 18, 60];

/** Colours a cell green or red when its first line is a signed percentage. */
function tintSigned(data: CellHookData) {
  if (data.section !== 'body') return;
  const first = String(data.cell.text[0] ?? '');
  const last = String(data.cell.text[data.cell.text.length - 1] ?? '');
  const probe = /^[+-]\d[\d,.]*%/.test(first) ? first : /^[+-]\d[\d,.]*%/.test(last) ? last : '';
  if (probe) data.cell.styles.textColor = probe.startsWith('-') ? RED : GREEN;
}

/** Builds the report (every page except the watchlist) and downloads it as a PDF file. */
export function downloadReportPdf(report: Screener, accuracy: Accuracy | null, live: LiveMap): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 36;
  const CW = W - 2 * M;
  let y = M;

  const font = (size: number, style: 'normal' | 'bold' = 'normal', color: RGB = INK) =>
    doc.setFont('helvetica', style).setFontSize(size).setTextColor(...color);
  const ensure = (space: number) => {
    if (y + space > H - M - 14) {
      doc.addPage();
      y = M;
    }
  };
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  /** Section header: a violet bar with a title, plus an optional one-line explanation. */
  const section = (title: string, sub?: string) => {
    ensure(110);
    y += 6;
    doc.setFillColor(...BRAND).roundedRect(M, y, CW, 26, 6, 6, 'F');
    font(13, 'bold', [255, 255, 255]).text(clean(title), M + 12, y + 17.5);
    y += 34;
    if (sub) {
      font(8.5, 'normal', MUTED);
      const lines = doc.splitTextToSize(clean(sub), CW) as string[];
      doc.text(lines, M, y + 6);
      y += lines.length * 10.5 + 6;
    }
  };
  const subheading = (text: string) => {
    ensure(70);
    font(10.5, 'bold', BRAND_DARK).text(clean(text), M, y + 8);
    y += 14;
  };
  const table = (head: string[], body: RowInput[], opts: Partial<UserOptions> = {}) => {
    autoTable(doc, {
      startY: y,
      head: [head.map(clean)],
      body: body.map((row) => (Array.isArray(row) ? row.map((c) => (typeof c === 'string' ? clean(c) : c)) : row)),
      margin: { left: M, right: M, bottom: M + 14 },
      theme: 'plain',
      rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: 8, cellPadding: { top: 4, bottom: 4, left: 5, right: 5 }, textColor: INK, overflow: 'linebreak', valign: 'middle', lineColor: LINE },
      headStyles: { fillColor: BRAND_SOFT, textColor: BRAND_DARK, fontStyle: 'bold', fontSize: 7.5 },
      bodyStyles: { lineWidth: { bottom: 0.5 } },
      didParseCell: tintSigned,
      ...opts,
    });
    y = lastY() + 16;
  };

  /** A small labelled number tile, used on the cover. */
  const tile = (x: number, top: number, w: number, label: string, value: string, sub: string, subColor: RGB = MUTED) => {
    doc.setFillColor(...BRAND_SOFT).setDrawColor(...LINE).roundedRect(x, top, w, 58, 8, 8, 'FD');
    font(7, 'bold', MUTED).text(clean(label).toUpperCase(), x + 10, top + 15);
    font(15, 'bold', INK).text(clean(value), x + 10, top + 34);
    font(8, 'normal', subColor).text(clean(sub), x + 10, top + 48);
  };

  // ---------------------------------------------------------------- cover band + key numbers
  doc.setFillColor(...BRAND).rect(0, 0, W, 112, 'F');
  doc.setFillColor(...LIME).rect(0, 112, W, 4, 'F');
  font(30, 'bold', [255, 255, 255]).text('StockKing', M, 52);
  font(10.5, 'normal', [233, 225, 255]).text('Daily NSE brief: top picks, market, ideas, F&O, gold & silver, news and track record', M, 74);
  font(8.5, 'normal', [233, 225, 255]).text(
    clean(`Data from ${ist(report.runAt)}  |  PDF made ${ist(new Date().toISOString())}  |  ${report.analysed ?? '-'} stocks scanned  |  F&O expiry ${report.expiry ?? '-'}`),
    M,
    94
  );
  y = 136;

  const nifty = report.indices.find((x) => x.name.toUpperCase().includes('NIFTY 50')) ?? report.indices[0];
  const bank = report.indices.find((x) => x.name.toUpperCase().includes('BANK'));
  const count = (side: string) => report.ideas.filter((i) => i.side === side).length;
  const s = accuracy?.ok ? accuracy.summary : null;
  const signColor = (v: number | null | undefined): RGB => (v === null || v === undefined ? MUTED : v >= 0 ? GREEN : RED);
  const tw = (CW - 2 * 10) / 3;
  tile(M, y, tw, 'Nifty 50', num(nifty?.close), `${pc(nifty?.changePct, 2)} today | ${nifty?.bias ?? '-'}`, signColor(nifty?.changePct));
  tile(M + tw + 10, y, tw, 'Bank Nifty', num(bank?.close), `${pc(bank?.changePct, 2)} today | ${bank?.bias ?? '-'}`, signColor(bank?.changePct));
  tile(M + 2 * (tw + 10), y, tw, 'India VIX', num(nifty?.vix), nifty?.vixState || '-');
  y += 68;
  tile(M, y, tw, 'Breadth', nifty?.breadthAbove50 !== null && nifty?.breadthAbove50 !== undefined ? `${nifty.breadthAbove50.toFixed(0)}%` : '-', `above 50-DMA | ${nifty?.advancers ?? '-'} up / ${nifty?.decliners ?? '-'} down`);
  tile(M + tw + 10, y, tw, 'Ideas today', String(report.ideas.length), `${count('LONG')} fresh | ${count('MOMENTUM')} momentum | ${count('SHORT')} short`);
  tile(
    M + 2 * (tw + 10),
    y,
    tw,
    'Track record',
    !s ? '-' : s.closed === 0 || s.hitRatePct === null ? 'Too early' : `${s.hitRatePct.toFixed(0)}% hit`,
    !s ? 'not available' : s.closed === 0 ? `${s.open} open, none closed yet` : `${s.wins} targets | ${s.stops} stops | ${s.open} open`
  );
  y += 76;

  // ---------------------------------------------------------------- top picks as cards
  const top = selectTopPicks(report.ideas, report.sectors, live);
  section(
    'Top picks',
    `Up to 3 strong-bullish longs that move with the market, sit in a sector not under pressure, risk at most 6% and offer at least 1.8x reward. ${top.considered} ideas passed the first filters.`
  );
  if (!top.picks.length) {
    font(9.5, 'normal', INK).text('No stock clears every check right now. Sitting out is better than forcing a weak trade.', M, y + 6);
    y += 22;
  }
  top.picks.forEach((p, i) => {
    const reasons = p.reasons.map((r) => doc.splitTextToSize(`-  ${clean(r)}`, CW - 24) as string[]);
    const h = 92 + reasons.reduce((n, l) => n + l.length * 10.5, 0);
    ensure(h + 10);
    doc.setDrawColor(...LINE).setFillColor(255, 255, 255).roundedRect(M, y, CW, h, 8, 8, 'FD');
    doc.setFillColor(...BRAND).roundedRect(M, y, 5, h, 2, 2, 'F');
    font(13, 'bold', INK).text(`${i + 1}. ${clean(p.idea.symbol)}`, M + 14, y + 20);
    font(8.5, 'normal', MUTED).text(clean(`${p.idea.company}${p.sector ? `  |  ${p.sector.name}` : ''}`), M + 14, y + 33);
    const q = live.get(p.idea.symbol);
    const status = live.size ? clean(p.status.label) : 'Live price unavailable - check before buying';
    font(8.5, 'bold', BRAND_DARK).text(status, W - M - 12, y + 20, { align: 'right' });
    if (q?.ok && q.price !== null) font(8.5, 'normal', MUTED).text(`Now ${rs(q.price)} (${pc(q.changePct, 2)} today)`, W - M - 12, y + 33, { align: 'right' });
    const cols: Array<[string, string, string, RGB]> = [
      [clean(p.idea.entryStyle || 'Entry'), rs(p.idea.entry), '', INK],
      ['Stop-loss', rs(p.idea.stop), pc(move(p.idea.entry, p.idea.stop)), RED],
      ['Target', rs(p.idea.target1), pc(move(p.idea.entry, p.idea.target1)), GREEN],
    ];
    const cw3 = (CW - 28) / 3;
    cols.forEach(([label, value, change, color], c) => {
      const x = M + 14 + c * cw3;
      font(7, 'bold', MUTED).text(label.toUpperCase(), x, y + 50);
      font(11, 'bold', color).text(value, x, y + 64);
      const valueWidth = doc.getTextWidth(value); // measured at the value's own font size
      if (change) font(8, 'normal', color).text(change, x + valueWidth + 6, y + 64);
    });
    let ry = y + 82;
    font(8.5, 'normal', INK);
    for (const lines of reasons) {
      doc.text(lines, M + 14, ry);
      ry += lines.length * 10.5;
    }
    y += h + 10;
  });

  // ---------------------------------------------------------------- market
  section('Market', 'Index levels, trend and the sectors with the strongest setups.');
  table(
    ['Index', 'Close', 'Today', '1 month', 'RSI', 'Bias', 'Support', 'Resistance'],
    report.indices.slice(0, TOP_N).map((x) => [x.name, num(x.close), pc(x.changePct, 2), pc(x.ret1m), num(x.rsi, 0), x.bias, num(x.support1, 0), num(x.resistance1, 0)])
  );
  if (report.sectors.length) {
    subheading(`Sector outlook (top ${Math.min(TOP_N, report.sectors.length)} by score)`);
    table(
      ['Sector', 'Outlook', 'Today', '1 week', '1 month', 'Above 20-DMA', 'Main reason'],
      [...report.sectors]
        .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
        .slice(0, TOP_N)
        .map((x) => [x.name, x.outlook, pc(x.changePct, 2), pc(x.ret1w), pc(x.ret1m), `${x.above20dma ?? '-'} of ${x.measured ?? '-'}`, x.why.find((w) => !/members are above/.test(w)) ?? x.why[0] ?? '-']),
      { columnStyles: { 0: { cellWidth: 72, fontStyle: 'bold' }, 6: { cellWidth: 170 } } }
    );
  }

  // ---------------------------------------------------------------- ideas
  const sides: Array<[string, string]> = [['LONG', 'Fresh longs'], ['MOMENTUM', 'Momentum leaders'], ['SHORT', 'Shorts']];
  section('Ideas', `Top ${TOP_N} in each list by rank. NEW = suggested for the first time in this scan.`);
  for (const [side, label] of sides) {
    const all = report.ideas.filter((i) => i.side === side).sort((a, b) => a.rank - b.rank);
    if (!all.length) continue;
    subheading(`${label}${all.length > TOP_N ? ` (top ${TOP_N} of ${all.length})` : ` (${all.length})`}`);
    table(
      ['Stock', 'Setup', 'Now', 'Entry', 'Stop-loss', 'Target', 'Reward : risk'],
      all.slice(0, TOP_N).map((i) => {
        const q = live.get(i.symbol);
        return [
          `${i.symbol}${i.isNew ? '  NEW' : ''}\n${i.company}`,
          i.setup,
          q?.ok && q.price !== null ? `${rs(q.price)}\n${pc(q.changePct, 2)} today` : rs(i.close),
          `${rs(i.entry)}\n${i.entryStyle}`,
          `${rs(i.stop)}\n${pc(move(i.entry, i.stop))}`,
          `${rs(i.target1)}\n${pc(move(i.entry, i.target1))}`,
          `${num(i.rewardRisk, 1)}x`,
        ];
      }),
      {
        columnStyles: { 0: { cellWidth: 118, fontStyle: 'bold' }, 1: { cellWidth: 82 } },
        didParseCell: (d) => {
          tintSigned(d);
          if (d.section === 'body' && (d.column.index === 4 || d.column.index === 5)) d.cell.styles.textColor = d.column.index === 4 ? RED : GREEN;
        },
      }
    );
  }

  // ---------------------------------------------------------------- F&O
  section(
    'F&O ideas',
    'Real NSE lot sizes and strikes. "Worth at target" is the option value for 1 lot at expiry if the stock reaches its target; your profit is that minus the premium you pay. Check live premiums on NSE or with your broker.'
  );
  table(
    ['Stock', 'What to buy', 'Lot', 'Exit if closes', 'Stock target', 'Worth at target (1 lot)'],
    report.fno.slice(0, TOP_N).map((f) => {
      const bullish = f.view.includes('Bullish');
      const spreadOnly = f.strategy.startsWith('Bull Call Spread') || f.strategy.startsWith('Bear Put Spread');
      const perShare =
        f.atmStrike !== null && f.underlyingTarget !== null
          ? Math.max(0, bullish ? f.underlyingTarget - f.atmStrike : f.atmStrike - f.underlyingTarget)
          : null;
      // A spread can never be worth more than the gap between its two strikes.
      const capped =
        perShare !== null && spreadOnly && f.farStrike !== null && f.atmStrike !== null
          ? Math.min(perShare, Math.abs(f.farStrike - f.atmStrike))
          : perShare;
      const worth = capped !== null && f.lotSize !== null ? capped * f.lotSize : null;
      return [
        `${f.symbol}\n${f.view}`,
        `${f.strategy}\n${f.legs}`,
        f.lotSize?.toLocaleString('en-IN') ?? '-',
        rs(f.underlyingStop),
        f.underlyingTarget === null ? '-' : `${rs(f.underlyingTarget)}\n${pc(move(f.underlyingEntry, f.underlyingTarget))}`,
        worth === null ? '-' : `${rs(worth, 0)}${spreadOnly ? ' (spread)' : ''}\nminus premium paid`,
      ];
    }),
    {
      columnStyles: { 0: { cellWidth: 72, fontStyle: 'bold' }, 1: { cellWidth: 190 } },
      didParseCell: (d) => {
        tintSigned(d);
        if (d.section === 'body' && d.column.index === 3) d.cell.styles.textColor = RED;
        if (d.section === 'body' && (d.column.index === 4 || d.column.index === 5)) d.cell.styles.textColor = GREEN;
      },
    }
  );

  // ---------------------------------------------------------------- gold & silver
  section(
    'Gold & Silver',
    report.metals.goldInr10g !== null ? `International gold: ${rs(report.metals.goldInr10g, 0)} per 10 g (COMEX x USD/INR, before import duty and GST). [Tata] marks Tata funds.` : '[Tata] marks Tata funds.'
  );
  if (report.metals.etfs.length) {
    table(
      ['ETF', 'Price', 'Today', '1 month', '1 year', 'Bias', 'Plan'],
      [...report.metals.etfs]
        .sort((a, b) => Number(b.tata) - Number(a.tata) || (b.score ?? 0) - (a.score ?? 0))
        .slice(0, TOP_N)
        .map((e) => [
          `${e.tata ? '[Tata] ' : ''}${e.symbol}\n${e.metal}`,
          rs(e.close),
          pc(e.changePct, 2),
          pc(e.ret1m),
          pc(e.ret1y),
          e.bias,
          e.entry !== null ? `${e.entryStyle} ${rs(e.entry)}\nStop ${rs(e.stop)} | Target ${rs(e.target1)}` : e.stretched || 'Wait',
        ]),
      { columnStyles: { 0: { cellWidth: 100, fontStyle: 'bold' }, 6: { cellWidth: 150 } } }
    );
  }

  // ---------------------------------------------------------------- stock news (market-wide news left out)
  const stockNews = report.news
    .filter((n) => n.scope !== 'market')
    .sort((a, b) => Date.parse(b.published || '') - Date.parse(a.published || ''))
    .slice(0, TOP_N);
  if (stockNews.length) {
    section('Stock news', `Latest ${stockNews.length} headlines about the picked stocks. Click a headline to open the article.`);
    table(
      ['Headline', 'Stock', 'Mood', 'Source', 'When'],
      stockNews.map((n) => [n.title, n.symbol || '-', n.sentiment || '-', n.source, ist(n.published, false)]),
      {
        columnStyles: { 0: { cellWidth: 270, textColor: BRAND_DARK }, 1: { fontStyle: 'bold' } },
        didParseCell: (d) => {
          if (d.section === 'body' && d.column.index === 2) {
            const mood = String(d.cell.raw);
            d.cell.styles.textColor = mood === 'Positive' ? GREEN : mood === 'Negative' ? RED : MUTED;
          }
        },
        didDrawCell: (d) => {
          const link = stockNews[d.row.index]?.link;
          if (d.section === 'body' && d.column.index === 0 && link) doc.link(d.cell.x, d.cell.y, d.cell.width, d.cell.height, { url: link });
        },
      }
    );
  }

  // ---------------------------------------------------------------- accuracy
  section(
    'Track record',
    accuracy?.ok
      ? `Ideas since ${ist(accuracy.since, false)}, graded against the entry, stop and target they were first suggested with. Showing the ${Math.min(TOP_N, accuracy.rows.length)} most recent.`
      : accuracy?.error ?? 'Track record unavailable.'
  );
  if (accuracy?.ok) {
    const sum = accuracy.summary;
    table(
      ['Hit rate', 'Targets hit', 'Stops hit', 'Still open', 'Waiting to enter', 'Average result'],
      [[sum.hitRatePct === null ? '-' : `${sum.hitRatePct.toFixed(0)}%`, String(sum.wins), String(sum.stops), String(sum.open), String(sum.notTriggered), pc(sum.avgResultPct)]],
      { styles: { fontSize: 10, fontStyle: 'bold', halign: 'center', cellPadding: 6, lineColor: LINE }, headStyles: { fillColor: BRAND_SOFT, textColor: BRAND_DARK, fontSize: 7.5, halign: 'center' } }
    );
    const status = (x: string) => (x === 'Not triggered' ? 'Waiting to enter' : x);
    table(
      ['Stock', 'Result', 'Suggested', 'Entry', 'Stop-loss', 'Target', 'Since suggested'],
      [...accuracy.rows]
        .sort((a, b) => (b.suggestedAt ?? '').localeCompare(a.suggestedAt ?? ''))
        .slice(0, TOP_N)
        .map((r) => [r.symbol, status(r.status), ist(r.suggestedAt, false), rs(r.entry), rs(r.stop), `${rs(r.target1)}\n${pc(r.target1Pct)}`, pc(r.changeSinceSuggestionPct, 2)]),
      {
        columnStyles: { 0: { fontStyle: 'bold' } },
        didParseCell: (d) => {
          tintSigned(d);
          if (d.section !== 'body') return;
          if (d.column.index === 1) {
            const v = String(d.cell.raw);
            d.cell.styles.textColor = v.startsWith('Target') ? GREEN : v.startsWith('Stop') ? RED : MUTED;
            d.cell.styles.fontStyle = 'bold';
          }
          if (d.column.index === 4) d.cell.styles.textColor = RED;
          if (d.column.index === 5) d.cell.styles.textColor = GREEN;
        },
      }
    );
  }

  // ---------------------------------------------------------------- footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(...LINE).line(M, H - 28, W - M, H - 28);
    font(7.5, 'normal', MUTED).text('StockKing  |  Rule-based screen on free, possibly delayed data. Not investment advice.', M, H - 16);
    doc.text(`Page ${p} of ${pages}`, W - M, H - 16, { align: 'right' });
  }

  const stamp = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const name = `StockKing-report-${stamp}.pdf`;
  doc.save(name);
  return name;
}
