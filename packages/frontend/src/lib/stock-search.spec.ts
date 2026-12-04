import { describe, expect, it } from 'vitest';

import { searchStocks } from './stock-search';

// Real rows from the stock lookup index (3 Dec 2026).
const stocks = [
  { symbol: 'WAAREEENER', displaySymbol: 'WAAREEENER', company: 'Waaree Energies Ltd.', aliases: '' },
  { symbol: 'WAAREERTL', displaySymbol: 'WAAREERTL', company: 'Waaree Renewable Technologies Limited', aliases: '' },
  { symbol: 'WAAREE.BO', displaySymbol: 'WAAREE', company: 'WAAREE TECHNOLOGIES LIMITED', aliases: '539337' },
  { symbol: 'WAAREEINDO', displaySymbol: 'WAAREEINDO', company: 'Indosolar Limited', aliases: '' },
  { symbol: 'RELIANCE', displaySymbol: 'RELIANCE', company: 'Reliance Industries Ltd.', aliases: '' },
  { symbol: 'TCS', displaySymbol: 'TCS', company: 'Tata Consultancy Services Ltd.', aliases: '' },
  { symbol: 'M&M', displaySymbol: 'M&M', company: 'Mahindra & Mahindra Ltd.', aliases: '' },
  { symbol: 'ADANIENT', displaySymbol: 'ADANIENT', company: 'Adani Enterprises Ltd.', aliases: '' },
  { symbol: 'ADANIGREEN', displaySymbol: 'ADANIGREEN', company: 'Adani Green Energy Ltd.', aliases: '' },
  { symbol: 'SBICARD', displaySymbol: 'SBICARD', company: 'SBI Cards and Payment Services Ltd.', aliases: '' },
  { symbol: 'SBIN', displaySymbol: 'SBIN', company: 'State Bank of India', aliases: '' },
  { symbol: 'CPEDU', displaySymbol: 'CPEDU', company: 'Career Point Edutech Limited', aliases: '' },
  { symbol: 'HCL-INSYS', displaySymbol: 'HCL-INSYS', company: 'HCL Infosystems Limited', aliases: '' },
  { symbol: 'INFY', displaySymbol: 'INFY', company: 'Infosys Ltd.', aliases: '' },
];
const find = (q: string) => searchStocks(stocks, q).map((s) => s.symbol);

describe('searchStocks', () => {
  it('finds Waaree Energies however it is typed', () => {
    for (const q of ['Waaree Energies', 'waare energies', 'waaree ener', 'WAAREEENER', 'waareeener', 'energies waaree', 'waree energies', 'Waaree Energies Ltd']) {
      expect(find(q), q).toContain('WAAREEENER');
    }
  });

  it('puts the exact symbol first, then symbol prefixes', () => {
    expect(find('WAAREE')[0]).toBe('WAAREE.BO');
    expect(find('WAAREE')).toEqual(expect.arrayContaining(['WAAREEENER', 'WAAREERTL', 'WAAREEINDO']));
    expect(find('tcs')[0]).toBe('TCS');
    expect(find('sbi')[0]).toBe('SBIN');
  });

  it('puts the typo match that starts the name ahead of looser ones', () => {
    expect(find('waree')[0]).toMatch(/^WAAREE/);
    expect(find('waree')).not.toContain('CPEDU');
  });

  it('puts names that start with the query first', () => {
    expect(find('infosys')[0]).toBe('INFY');
  });

  it('matches company names, BSE codes and symbols with symbols', () => {
    expect(find('reliance industries')).toEqual(['RELIANCE']);
    expect(find('539337')).toEqual(['WAAREE.BO']);
    expect(find('m&m')[0]).toBe('M&M');
    expect(find('mahindra')).toEqual(['M&M']);
  });

  it('needs every typed word to match, and does not over-match', () => {
    expect(find('adani green')).toEqual(['ADANIGREEN']);
    expect(find('waaree solar')).toEqual([]);
    expect(find('xyz')).toEqual([]);
    expect(find('   ')).toEqual([]);
  });
});
