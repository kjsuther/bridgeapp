import type { Contract, HandScore } from '@/types/bridge';

export interface BoardHistoryHand {
  id: string;
  game_id: string;
  board_number: number;
  hand_number: number;
  hand_role: string;
  original_hand_id: string | null;
  phase: string;
  contract: Contract | null;
  score: HandScore | null;
  imp_result: { imps?: number; netPoints?: number } | null;
  vulnerability: string;
}

interface BoardHistoryEntry {
  boardNumber: number;
  originalHandNumber: number | null;
  replayHandNumber: number | null;
  original: BoardHistoryHand | null;
  replay: BoardHistoryHand | null;
  completed: boolean;
}

export function boardHistory(hands: BoardHistoryHand[]): BoardHistoryEntry[] {
  const originals = hands.filter(hand => hand.hand_role === 'original');
  const entries: BoardHistoryEntry[] = originals.flatMap(original => {
    const replays = hands.filter(hand => hand.hand_role === 'replay' && hand.original_hand_id === original.id);
    return (replays.length ? replays : [null]).map(replay => ({
      boardNumber: original.board_number,
      originalHandNumber: original.hand_number,
      replayHandNumber: replay?.hand_number ?? null,
      original, replay,
      completed: !!replay && ['scoring', 'finished'].includes(replay.phase),
    }));
  });
  const originalIds = new Set(originals.map(hand => hand.id));
  for (const replay of hands.filter(hand => hand.hand_role === 'replay' && !originalIds.has(hand.original_hand_id ?? ''))) {
    entries.push({ boardNumber: replay.board_number, originalHandNumber: null, replayHandNumber: replay.hand_number,
      original: null, replay, completed: ['scoring', 'finished'].includes(replay.phase) });
  }
  return entries.sort((a, b) => b.boardNumber - a.boardNumber || (b.replayHandNumber ?? 0) - (a.replayHandNumber ?? 0));
}
