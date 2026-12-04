import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
vi.mock('@/lib/rayfin-client', () => ({
  getRayfinClient: () => Promise.resolve({ functions: { askStockKing: { invoke } } }),
}));

import { AskStockKing } from './AskStockKing';

describe('AskStockKing floating chat', () => {
  it('opens from the launcher, asks the data agent and shows the answer', async () => {
    invoke.mockResolvedValue({
      ok: true,
      error: null,
      question: "What are today's top picks and why?",
      answer: '| Rank | Symbol |\n|---|---|\n| 1 | CIPLA |',
      seconds: 21.4,
    });
    render(<AskStockKing />);

    const launcher = screen.getByRole('button', { name: /ask stockking ai/i });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(launcher);
    expect(screen.getByRole('dialog', { name: 'Ask StockKing AI' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: /today's top picks and why/i }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith({ question: "What are today's top picks and why?" }, { timeoutMs: 270000 }));
    await waitFor(() => expect(screen.getByRole('cell', { name: 'CIPLA' })).toBeInTheDocument());
    expect(screen.getByText('Answered in 21.4s')).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the agent error with a retry', async () => {
    invoke.mockResolvedValue({ ok: false, error: 'The data agent is busy right now. Try again in a minute.', question: 'x', answer: '', seconds: null });
    render(<AskStockKing />);
    fireEvent.click(screen.getByRole('button', { name: /ask stockking ai/i }));
    fireEvent.change(screen.getByLabelText('Ask a question'), { target: { value: 'How is the Nifty doing?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send question' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('busy right now'));
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });
});
