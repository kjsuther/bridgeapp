import { expect, it } from 'vitest';
import { boardHistory, type BoardHistoryHand } from './boardHistory';
const hand = (id: string, number: number, board: number, original: string | null = null): BoardHistoryHand => ({
  id, game_id:'game', hand_number:number, board_number:board, hand_role:original?'replay':'original', original_hand_id:original,
  phase:'finished', contract:null,score:null,imp_result:null,vulnerability:'none',
});
it('keeps permanent board identities when replays finish out of order or history is filtered', () => {
  const hands=[hand('a',24,18),hand('b',25,19),hand('br',28,19,'b'),hand('ar',29,18,'a')];
  expect(boardHistory(hands).map(b=>[b.boardNumber,b.originalHandNumber,b.replayHandNumber])).toEqual([[19,25,28],[18,24,29]]);
  expect(boardHistory([hands[0],hands[3]])[0].boardNumber).toBe(18);
});
it('includes boards awaiting replay and active or passed-out replay hands', () => {
  const a=hand('a',24,18),b=hand('b',25,19),br=hand('br',29,19,'b');br.phase='playing';
  const entries=boardHistory([a,b,br]);
  expect(entries.map(b=>[b.boardNumber,b.replayHandNumber,b.completed])).toEqual([[19,29,false],[18,null,false]]);
  br.phase='finished'; expect(boardHistory([b,br])[0].completed).toBe(true);
});

it('keeps legacy orphan replays visible without inventing an original hand number', () => {
  const entry = boardHistory([hand('orphan',29,18,'deleted-original')])[0];
  expect(entry).toMatchObject({boardNumber:18,originalHandNumber:null,replayHandNumber:29,original:null});
});
