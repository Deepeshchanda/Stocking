import type { ReactNode } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';

import { cn } from '@/lib/utils';

/** A frosted strip that sits under each section title and holds its filters. */
export function FilterBar({
  children,
  shown,
  total,
  onReset,
  active,
}: {
  children: ReactNode;
  shown: number;
  total: number;
  onReset(): void;
  active: boolean;
}) {
  return (
    <div className="glass flex flex-col gap-300 rounded-2xl p-300">
      <div className="flex flex-wrap items-center gap-300">
        <SlidersHorizontal className="icon-size-200 text-muted-foreground" aria-hidden="true" />
        {children}
      </div>
      <div className="flex items-center justify-between text-200 text-muted-foreground">
        <span aria-live="polite">
          Showing <span className="font-semibold text-foreground">{shown}</span> of {total}
        </span>
        {active ? (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-100 rounded-full px-200 py-100 font-semibold text-brand-foreground hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="icon-size-100" aria-hidden="true" /> Clear filters
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function ChipGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<readonly [NoInfer<T>, string]>;
  value: T;
  onChange(value: NoInfer<T>): void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-100">
      <span className="mr-100 text-200 font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onChange(key)}
          className={cn(
            'rounded-full border px-300 py-100 text-200 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            value === key
              ? 'border-transparent bg-foreground text-background'
              : 'border-border bg-card/60 hover:border-primary/50'
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        'inline-flex items-center gap-200 rounded-full border px-300 py-100 text-200 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        checked ? 'border-transparent bg-accent text-accent-foreground' : 'border-border bg-card/60 hover:border-primary/50'
      )}
    >
      <span
        aria-hidden="true"
        className={cn('h-200 w-200 rounded-full border', checked ? 'border-accent-foreground bg-accent-foreground' : 'border-muted-foreground')}
      />
      {label}
    </button>
  );
}

export function SearchBox({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange(value: string): void;
  placeholder: string;
}) {
  return (
    <div className="relative min-w-[180px] flex-1 sm:max-w-[260px]">
      <label htmlFor={id} className="sr-only">{label}</label>
      <Search className="pointer-events-none absolute left-300 top-1/2 icon-size-200 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={60}
        className="w-full rounded-full border border-input bg-card/70 py-200 pl-800 pr-300 text-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </div>
  );
}

export function SortSelect<T extends string>({
  id,
  value,
  options,
  onChange,
}: {
  id: string;
  value: T;
  options: ReadonlyArray<readonly [NoInfer<T>, string]>;
  onChange(value: NoInfer<T>): void;
}) {
  return (
    <div className="flex items-center gap-200">
      <label htmlFor={id} className="text-200 font-semibold uppercase tracking-wider text-muted-foreground">Sort</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="rounded-full border border-input bg-card/70 px-300 py-100 text-200 font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>{text}</option>
        ))}
      </select>
    </div>
  );
}
