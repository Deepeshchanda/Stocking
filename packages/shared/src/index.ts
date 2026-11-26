/**
 * Browser-safe contracts shared by the data registration package and frontend.
 *
 * Keep each record shape aligned with its decorated runtime entity in
 * `@rayfin-app/data`. This package must stay isomorphic, so do not import the
 * decorated classes here.
 */
export interface WatchItemRecord {
  id: string;
  symbol: string;
  createdAt: Date;
  owner_id: string;
}

export interface QuoteSnapshotRecord {
  id: string;
  symbol: string;
  priceCents: number;
  prevCloseCents: number;
  high20Cents: number;
  breakout: boolean;
  asOf: Date;
  owner_id: string;
}

export type UniversalAppSchema = {
  WatchItem: WatchItemRecord;
  QuoteSnapshot: QuoteSnapshotRecord;
};
