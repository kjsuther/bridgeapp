import type { Deal, Contract, AuctionEntry, PlayState, Seat, Vulnerability, HandScore } from './bridge';

export interface HandDetail {
  handId: string;
  boardNumber?: number | null;
  originalHandNumber?: number | null;
  replayHandNumber?: number | null;
  deal: Deal;
  auction: AuctionEntry[];
  contract: Contract;
  score: HandScore;
  playState: PlayState;
  vulnerability: Vulnerability;
  dealer: Seat;
}

export type SeatNames = Record<Seat, string>;

