import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { scoreHand } from '@/lib/scoring';
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
import { HistoryBoardCard, type HistoryBoard } from './History';
const contract = {level:4,strain:'H',declarer:'S',doubled:0,tricksMade:10} as const;
const board: HistoryBoard = {boardNumber:18,originalHandNumber:24,replayHandNumber:29,
  completed:true,scored:true,originalComplete:true,originalHandId:'original',replayHandId:'replay',
  vulnerability:'none', originalContract:contract,replayContract:contract,
  originalScore:scoreHand(contract,'none'),replayScore:scoreHand(contract,'none'),
  imps:0,netPoints:0,tableName:'Table',tableId:'table',createdAt:''};
it('shows all three identifiers on a completed comparison card', () => {
  const html=renderToStaticMarkup(<HistoryBoardCard board={board} onCompare={() => {}} />);
  expect(html).toContain('Board 18');expect(html).toContain('Original hand 24');expect(html).toContain('Replay hand 29');
  expect(html).not.toContain('disabled=');
});
it('keeps awaiting boards visible without presenting an unplayed replay as a scored zero', () => {
  const html=renderToStaticMarkup(<HistoryBoardCard board={{...board,replayHandId:null,replayHandNumber:null,replayContract:null,replayScore:null,completed:false,scored:false}} onCompare={() => {}} />);
  expect(html).toContain('Board 18');expect(html).toContain('Awaiting replay');
  expect(html).toContain('Not scored');expect(html).not.toContain('0 IMP');
  expect(html).toContain('disabled=');
});

it('shows signed individual IMPs and raw points for Team B in history',()=>{
  const html=renderToStaticMarkup(<HistoryBoardCard board={{...board,imps:4,netPoints:160,viewerTeam:'B'}} onCompare={()=>{}} />);
  expect(html).toContain('Team B -4 IMP');expect(html).toContain('Team B: -160 pts');
});
