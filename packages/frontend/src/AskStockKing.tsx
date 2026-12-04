import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, Check, Copy, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import type { AppFunctionsSchema } from '@rayfin-app/functions/types';

import { Markdown } from '@/lib/markdown';
import { getRayfinClient } from '@/lib/rayfin-client';
import { cn } from '@/lib/utils';

type Answer = AppFunctionsSchema['askStockKing']['output'];

/** A data-agent answer usually takes 20-90 s; the function itself gives up after 4 minutes. */
const ASK_TIMEOUT_MS = 270_000;
const MAX_QUESTION = 500;

const SUGGESTIONS: Array<[string, string]> = [
  ['🏆', "What are today's top picks and why?"],
  ['📊', 'How is the Nifty doing today?'],
  ['✨', 'Which ideas are new in the latest scan?'],
  ['🔥', 'Which F&O ideas are there today?'],
  ['🧭', 'Which sectors look strongest?'],
  ['🎯', 'What is the hit rate by side?'],
];

// Clock and id helpers live outside the component: they run only in event handlers, never during render.
const nowMs = () => Date.now();
const newTurnId = () => `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

interface Turn {
  id: string;
  question: string;
  status: 'loading' | 'done' | 'error';
  answer: string;
  error: string;
  seconds: number | null;
  startedAt: number;
}

function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <span className="font-numeric">{Math.max(0, Math.round((now - startedAt) / 1000))}s</span>;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard
          ?.writeText(text)
          .then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          })
          .catch(() => undefined);
      }}
      className="inline-flex items-center gap-100 rounded-full px-200 py-100 text-200 font-semibold text-muted-foreground hover:bg-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {copied ? <Check className="icon-size-100" aria-hidden="true" /> : <Copy className="icon-size-100" aria-hidden="true" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function AgentAvatar() {
  return (
    <span className="flex size-700 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden="true">
      <Sparkles className="icon-size-100" />
    </span>
  );
}

/** One question and its answer, shown as chat bubbles. */
function Exchange({ turn, onRetry }: { turn: Turn; onRetry: () => void }) {
  return (
    <li className="flex flex-col gap-300">
      <p className="ml-auto max-w-[85%] rounded-3xl rounded-br-md bg-primary px-400 py-200 text-300 text-primary-foreground">{turn.question}</p>
      <div className="flex items-start gap-200">
        <AgentAvatar />
        <div className="min-w-0 flex-1 rounded-3xl rounded-tl-md border border-border bg-card px-400 py-300">
          {turn.status === 'loading' ? (
            <div className="flex flex-col gap-200" role="status">
              <div className="flex gap-100" aria-hidden="true">
                {[0, 1, 2].map((n) => (
                  <span key={n} className="think-dot size-200 rounded-full bg-primary" />
                ))}
              </div>
              <p className="text-200 text-muted-foreground">
                Reading the latest scan… usually 20–90 seconds. <Elapsed startedAt={turn.startedAt} />
              </p>
            </div>
          ) : null}
          {turn.status === 'error' ? (
            <div className="flex flex-col items-start gap-200" role="alert">
              <p className="text-300 text-destructive">{turn.error}</p>
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-100 rounded-full bg-primary px-300 py-100 text-200 font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RefreshCw className="icon-size-100" aria-hidden="true" /> Try again
              </button>
            </div>
          ) : null}
          {turn.status === 'done' ? (
            <div className="flex flex-col gap-200">
              <div className="min-w-0 [&_table]:text-100">
                <Markdown text={turn.answer} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-100 border-t border-border pt-200">
                <span className="text-100 text-muted-foreground">{turn.seconds !== null ? `Answered in ${turn.seconds}s` : 'StockKing Data Agent'}</span>
                <CopyButton text={turn.answer} />
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/**
 * Floating "Ask StockKing AI" assistant, like a shop's chat widget: a highlighted button in the
 * corner opens a chat panel backed by the StockKing Data Agent. The chat survives closing the panel
 * and switching views (kept in memory for this visit only).
 */
export function AskStockKing() {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [announce, setAnnounce] = useState('');
  const [seen, setSeen] = useState(0);
  const mounted = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Focus the box when the panel opens; keep the newest message in view.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [turns, open]);

  // Answers that arrived while the panel was closed show as a badge on the launcher.
  const answered = turns.filter((t) => t.status !== 'loading').length;
  const unread = open ? 0 : Math.max(0, answered - seen);
  const thinking = turns.some((t) => t.status === 'loading');

  const openPanel = () => {
    setSeen(answered);
    setOpen(true);
  };
  const close = () => {
    setSeen(answered);
    setOpen(false);
    launcherRef.current?.focus();
  };

  const update = (id: string, patch: Partial<Turn>) => setTurns((all) => all.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  const run = (id: string, question: string) => {
    update(id, { status: 'loading', answer: '', error: '', seconds: null, startedAt: nowMs() });
    void getRayfinClient()
      .then((client) => client.functions.askStockKing.invoke({ question }, { timeoutMs: ASK_TIMEOUT_MS }))
      .then((res: Answer) => {
        if (!mounted.current) return;
        update(id, res.ok ? { status: 'done', answer: res.answer, seconds: res.seconds } : { status: 'error', error: res.error ?? 'The data agent could not answer.' });
        setAnnounce(res.ok ? 'StockKing answered.' : (res.error ?? 'No answer.'));
      })
      .catch((error: unknown) => {
        if (!mounted.current) return;
        const message =
          error instanceof Error && /timeout|timed out/i.test(error.message)
            ? 'The answer took too long. Try a narrower question.'
            : 'Could not reach StockKing. Check your connection and try again.';
        update(id, { status: 'error', error: message });
        setAnnounce(message);
      });
  };

  const ask = (raw: string) => {
    const question = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_QUESTION);
    if (question.length < 3) return;
    const turn: Turn = {
      id: newTurnId(),
      question,
      status: 'loading',
      answer: '',
      error: '',
      seconds: null,
      startedAt: nowMs(),
    };
    setTurns((all) => [...all, turn].slice(-20));
    run(turn.id, question);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    ask(draft);
    setDraft('');
  };

  return (
    <>
      {/* Launcher */}
      <button
        ref={launcherRef}
        type="button"
        onClick={() => (open ? close() : openPanel())}
        aria-expanded={open}
        aria-controls="ask-panel"
        className={cn(
          'fixed bottom-500 right-500 z-40 inline-flex items-center gap-200 rounded-full bg-primary py-300 pl-300 pr-500 text-300 font-bold text-primary-foreground shadow-xl transition-transform hover:-translate-y-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40 motion-reduce:transition-none',
          open && 'max-sm:hidden'
        )}
      >
        <span className="relative flex size-700 items-center justify-center rounded-full bg-accent text-accent-foreground">
          {!open ? <span className="absolute inset-0 animate-ping rounded-full bg-accent/60 motion-reduce:hidden" aria-hidden="true" /> : null}
          {open ? <X className="relative icon-size-200" aria-hidden="true" /> : <Sparkles className="relative icon-size-200" aria-hidden="true" />}
        </span>
        {open ? 'Close' : thinking ? 'StockKing is thinking…' : 'Ask StockKing AI'}
        {unread ? (
          <span className="absolute -right-100 -top-100 flex size-500 items-center justify-center rounded-full bg-destructive text-100 font-bold text-destructive-foreground">
            {unread}
            <span className="sr-only"> new answers</span>
          </span>
        ) : null}
      </button>

      {/* Chat panel */}
      <section
        id="ask-panel"
        role="dialog"
        aria-label="Ask StockKing AI"
        aria-hidden={!open}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close();
        }}
        className={cn(
          'fixed inset-x-300 bottom-300 z-50 flex h-[min(680px,calc(100dvh-24px))] flex-col overflow-hidden rounded-4xl border border-border bg-background shadow-2xl sm:inset-x-auto sm:bottom-[88px] sm:right-500 sm:w-[440px]',
          !open && 'hidden'
        )}
      >
        <header className="flex items-center justify-between gap-300 bg-primary px-500 py-400 text-primary-foreground">
          <div className="flex items-center gap-300">
            <span className="flex size-800 items-center justify-center rounded-full bg-accent text-accent-foreground" aria-hidden="true">
              <Sparkles className="icon-size-200" />
            </span>
            <div>
              <h2 className="font-heading text-400 font-bold leading-tight">Ask StockKing AI</h2>
              <p className="text-200 opacity-85">Answers from today’s scan · exact numbers</p>
            </div>
          </div>
          <div className="flex items-center gap-100">
            {turns.length ? (
              <button
                type="button"
                onClick={() => setTurns([])}
                aria-label="Clear the chat"
                className="rounded-full p-200 hover:bg-primary-foreground/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
              >
                <Trash2 className="icon-size-200" aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={close}
              aria-label="Close the chat"
              className="rounded-full p-200 hover:bg-primary-foreground/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
            >
              <X className="icon-size-200" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div ref={listRef} className="flex-1 overflow-y-auto px-400 py-400">
          {turns.length ? (
            <ol className="flex flex-col gap-500" aria-label="Conversation">
              {turns.map((turn) => (
                <Exchange key={turn.id} turn={turn} onRetry={() => run(turn.id, turn.question)} />
              ))}
            </ol>
          ) : (
            <div className="flex flex-col gap-400">
              <div className="flex items-start gap-200">
                <AgentAvatar />
                <p className="rounded-3xl rounded-tl-md border border-border bg-card px-400 py-300 text-300">
                  Hi! 👋 Ask me anything about today’s StockKing scan: top picks, any stock’s verdict, F&amp;O, sectors, gold &amp; silver,
                  news or the track record.
                </p>
              </div>
              <div className="flex flex-col gap-200 pl-800" aria-label="Suggested questions">
                {SUGGESTIONS.map(([emoji, question]) => (
                  <button
                    key={question}
                    type="button"
                    onClick={() => ask(question)}
                    className="w-fit rounded-full border border-primary/30 bg-card px-400 py-200 text-left text-200 font-semibold text-brand-foreground transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span aria-hidden="true">{emoji} </span>
                    {question}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <form onSubmit={submit} className="flex items-center gap-200 border-t border-border bg-card p-300">
          <label htmlFor="ask-input" className="sr-only">
            Ask a question
          </label>
          <input
            ref={inputRef}
            id="ask-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={MAX_QUESTION}
            placeholder="Ask about any stock, pick or sector…"
            autoComplete="off"
            className="min-w-0 flex-1 rounded-full border border-input bg-background px-400 py-200 text-300 placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            type="submit"
            disabled={draft.trim().length < 3}
            aria-label="Send question"
            className="flex size-800 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
          >
            <ArrowUp className="icon-size-200" aria-hidden="true" />
          </button>
        </form>
        <p className="bg-card px-400 pb-200 text-center text-100 text-muted-foreground">Rule-based screen on free, possibly delayed data. Not investment advice.</p>
      </section>

      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </>
  );
}
