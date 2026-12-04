import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Markdown } from './markdown';

// Shape of a real StockKing Data Agent answer (3 Dec 2026).
const ANSWER = `Today’s StockKing top picks are **CIPLA**, DRREDDY and AUROPHARMA.

| Rank | Symbol | Entry | Stop | 1M Return % |
|------|--------|------:|-----:|------------:|
| 1 | CIPLA | 1464 | 1406.12 | +5.55 |
| 2 | DRREDDY | 1405 | 1350.02 | -4.69 |

- All three are in strong uptrends
- See [Google Finance](https://www.google.com/finance)

Rule-based screen. Not investment advice.`;

describe('Markdown', () => {
  it('renders tables, bold text, lists and links from an agent answer', () => {
    render(<Markdown text={ANSWER} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByRole('columnheader', { name: 'Symbol' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '1406.12' })).toBeInTheDocument();
    expect(screen.getByText('CIPLA', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Google Finance' })).toHaveAttribute('href', 'https://www.google.com/finance');
  });

  it('colours signed numbers in tables', () => {
    render(<Markdown text={ANSWER} />);
    expect(screen.getByRole('cell', { name: '+5.55' }).className).toContain('text-success');
    expect(screen.getByRole('cell', { name: '-4.69' }).className).toContain('text-destructive');
  });

  it('never turns answer text into HTML or unsafe links', () => {
    const { container } = render(<Markdown text={'<img src=x onerror=alert(1)> [click](javascript:alert(1))'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});
