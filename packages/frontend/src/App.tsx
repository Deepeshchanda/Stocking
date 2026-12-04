import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

import { useTheme } from '@/hooks/theme.context';
import { DownloadReport } from '@/components/DownloadReport';
import { cn } from '@/lib/utils';
import { Accuracy } from './Accuracy';
import { AskStockKing } from './AskStockKing';
import { Screener, type ScreenerSection } from './Screener';
import { StockSearch } from './StockSearch';
import { TopPicksHistory } from './TopPicksHistory';
import { WatchlistDesk } from './WatchlistDesk';

type View = ScreenerSection | 'accuracy' | 'watchlist' | 'stock';

const VIEWS: ReadonlyArray<readonly [View, string, string]> = [
  ['top', '🏆 Top picks', 'At most 3 of today’s most reliable setups. Tap a card to flip it and see why it was picked'],
  ['stock', '🔎 Stock search', 'Any NSE or BSE stock or ETF: patterns, buy or sell, upside and quarterly results'],
  ['market', '📊 Market', 'Nifty, Bank Nifty, VIX, breadth and the sector outlook'],
  ['ideas', '✨ Ideas', 'Fresh longs, momentum leaders and shorts'],
  ['fno', '🔥 F&O', 'Option strategies with real lot sizes'],
  ['metals', '🥇 Gold & Silver', 'Tata Gold, Tata Silver and other gold & silver ETFs'],
  ['news', '📰 News', 'Headlines with links to the articles'],
  ['accuracy', '🎯 Accuracy', 'How every past pick did against its entry, stop and targets'],
  ['watchlist', '⭐ Watchlist', 'Your tickers, prices and trade planner'],
];

const isView = (value: string): value is View => VIEWS.some(([key]) => key === value);

/** The view lives in the URL hash so a reload or a shared link opens the same view (#stock/MCX for a stock). */
function readView(): View {
  const hash = window.location.hash.replace('#', '').split('/')[0];
  return isView(hash) ? hash : 'top';
}

function readStock(): string | null {
  const [view, symbol] = window.location.hash.replace('#', '').split('/');
  return view === 'stock' && symbol ? decodeURIComponent(symbol).toUpperCase() : null;
}

function App() {
  const { isDark, toggleTheme } = useTheme();
  const [view, setView] = useState<View>(readView);
  const [stock, setStock] = useState<string | null>(readStock);

  useEffect(() => {
    const onHash = () => {
      setView(readView());
      setStock(readStock());
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
    };
  }, []);

  const go = (next: View) => {
    if (window.location.hash !== `#${next}`) window.history.pushState(null, '', `#${next}`);
    setView(next);
    if (next !== 'stock') setStock(null);
    window.scrollTo({ top: 0 });
  };

  const openStock = (symbol: string) => {
    window.history.pushState(null, '', `#stock/${encodeURIComponent(symbol)}`);
    setView('stock');
    setStock(symbol);
    window.scrollTo({ top: 0 });
  };

  const current = VIEWS.find(([key]) => key === view);

  return (
    <div className="min-h-screen text-foreground">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-600 px-400 py-600 md:px-800">
        <header className="flex flex-wrap items-center justify-between gap-400">
          <div className="flex items-center gap-300">
            <h1 className="text-gradient text-hero-800 font-extrabold leading-none tracking-tight">StockKing</h1>
            <span className="hidden rounded-full bg-accent px-300 py-100 text-200 font-bold text-accent-foreground sm:inline">
              NSE · Nifty · F&amp;O 📈
            </span>
          </div>
          <div className="flex items-start gap-200">
            <DownloadReport />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="glass rounded-full p-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isDark ? <Sun className="icon-size-200" /> : <Moon className="icon-size-200" />}
            </button>
          </div>
        </header>

        <nav
          aria-label="Views"
          className="glass sticky top-300 z-10 -mx-100 flex gap-100 overflow-x-auto rounded-full p-100"
        >
          {VIEWS.map(([key, label]) => (
            <a
              key={key}
              href={`#${key}`}
              aria-current={view === key ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                go(key);
              }}
              className={cn(
                'shrink-0 whitespace-nowrap rounded-full px-400 py-200 text-300 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                view === key ? 'bg-foreground text-background' : 'hover:bg-hover'
              )}
            >
              {label}
            </a>
          ))}
        </nav>

        {current ? <p className="-mt-300 text-300 text-muted-foreground">{current[2]}</p> : null}

        <main className="flex flex-col gap-800">
          {view === 'watchlist' ? (
            <WatchlistDesk />
          ) : view === 'accuracy' ? (
            <Accuracy />
          ) : view === 'stock' ? (
            <StockSearch symbol={stock} onSelect={openStock} />
          ) : (
            <Screener section={view} />
          )}
          {view === 'top' ? <TopPicksHistory /> : null}
        </main>

        <AskStockKing />

        <footer className="border-t border-border pb-[72px] pt-400 text-200 text-muted-foreground">
          Rule-based technical screen on free, possibly delayed data. It can’t predict prices and isn’t investment advice. DYOR. 🫡
        </footer>
      </div>
    </div>
  );
}

export default App;
