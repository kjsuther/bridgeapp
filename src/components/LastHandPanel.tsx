import { useEffect, useState } from 'react';
import { useGame } from '@/context/GameContext';
import { loadPreviousHand, type PreviousHand } from '@/lib/previousHand';
import { rawScoreForNS } from '@/lib/impScoring';
import { teamForSeat, teamPoints } from '@/lib/teamPerspective';
import { openDoubleDummyWindow } from '@/lib/historyWindow';
import { SEATS } from '@/types/bridge';
import { sortHand } from '@/lib/dealing';
import { BoardIdentity } from './BoardIdentity';
import { TeamImpResult } from './TeamImpResult';
import { HandDisplay } from './CardDisplay';

export function LastHandPanel() {
  const {gameId,handNumber,mySeat} = useGame();
  const [hand,setHand] = useState<PreviousHand | null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState(false);
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    let cancelled=false;
    setLoading(true);setError(false);
    if (!gameId) {setLoading(false);return;}
    loadPreviousHand(gameId,handNumber).then(result=>{if(!cancelled)setHand(result);})
      .catch(()=>{if(!cancelled)setError(true);}).finally(()=>{if(!cancelled)setLoading(false);});
    return ()=>{cancelled=true;};
  },[gameId,handNumber,retry]);
  if (loading) return <p role="status" className="p-3 text-sm text-slate-300">Loading last hand…</p>;
  if (error) return <div role="alert" className="p-3 text-sm text-amber-200">Could not load the last hand. <button className="underline" onClick={()=>setRetry(n=>n+1)}>Retry</button></div>;
  if (!hand) return <p className="p-3 text-sm text-slate-300">No previous completed hand in this game yet.</p>;
  const team=teamForSeat(mySeat);
  return <section className="space-y-3 rounded-xl border border-slate-700 bg-slate-800/70 p-3 text-sm text-slate-200">
    <h3 className="font-semibold text-white">Last Hand</h3>
    <BoardIdentity {...hand} />
    <p>{hand.score?.summary ?? 'Passed out — no contract reached.'}</p>
    {hand.contract && <p>Raw score: {teamPoints(rawScoreForNS(hand.contract,hand.vulnerability),team)} pts</p>}
    {hand.imps != null && <p><TeamImpResult imps={hand.imps} team={team} /></p>}
    {hand.netPoints != null && <p>Comparison: {teamPoints(hand.netPoints,team)} pts</p>}
    {hand.contract && <button onClick={()=>openDoubleDummyWindow(hand.id)} className="w-full rounded-lg bg-amber-700 px-3 py-2 text-white">Open double-dummy analysis</button>}
    <details><summary className="cursor-pointer text-emerald-300">Starting hands</summary>
      {hand.deal ? SEATS.map(seat=><div key={seat} className="mt-3 overflow-x-auto"><p className="mb-1">{seat}</p><HandDisplay hand={sortHand(hand.deal![seat],hand.contract?.strain)} seat={seat} cardWidth={30} layout="side" /></div>)
      : <p className="mt-2">Starting cards are unavailable.</p>}
    </details>
  </section>;
}
