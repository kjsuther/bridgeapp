import { supabase } from '@/lib/supabase';
import { jsonToDeal } from '@/lib/dealing';
import type { Contract, Deal, HandScore, Vulnerability } from '@/types/bridge';
export interface PreviousHand {
  id: string; boardNumber: number; originalHandNumber: number | null; replayHandNumber: number | null;
  contract: Contract | null; score: HandScore | null; vulnerability: Vulnerability;
  imps: number | null; netPoints: number | null; deal: Deal | null;
}
export async function loadPreviousHand(gameId: string, beforeHand: number): Promise<PreviousHand | null> {
  const {data:hand,error} = await supabase.from('hands').select('id,game_id,board_number,hand_number,hand_role,contract,score,vulnerability,imp_result')
    .eq('game_id',gameId).lt('hand_number',beforeHand).in('phase',['scoring','finished'])
    .order('hand_number',{ascending:false}).limit(1).maybeSingle();
  if (error) throw error;
  if (!hand) return null;
  const [relatedResult, cardsResult] = await Promise.all([
    supabase.from('hands').select('hand_number,hand_role').eq('game_id',gameId).eq('board_number',hand.board_number),
    supabase.from('hand_cards').select('seat,cards').eq('hand_id',hand.id),
  ]);
  if (relatedResult.error) throw relatedResult.error;
  const related = relatedResult.data ?? [];
  const cards = cardsResult.error ? [] : cardsResult.data ?? [];
  const completeCards = cards.length === 4 && cards.every(row => Array.isArray(row.cards) && row.cards.length === 13);
  return {id:hand.id,boardNumber:hand.board_number,
    originalHandNumber:related.find(row=>row.hand_role==='original')?.hand_number ?? null,
    replayHandNumber:hand.hand_role==='replay' ? hand.hand_number : related.find(row=>row.hand_role==='replay')?.hand_number ?? null,
    contract:hand.contract as Contract | null,score:hand.score as HandScore | null,vulnerability:hand.vulnerability as Vulnerability,
    imps:hand.imp_result?.imps ?? null,netPoints:hand.imp_result?.netPoints ?? null,
    deal:completeCards ? jsonToDeal(Object.fromEntries(cards.map(row=>[row.seat,row.cards]))) : null,
  };
}
