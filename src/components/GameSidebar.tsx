import { useEffect, useState, type ReactNode } from 'react';
import { useGame } from '@/context/GameContext';
import { openHistoryWindow } from '@/lib/historyWindow';
import { ScorePanel } from './ScorePanel';
import { LastHandPanel } from './LastHandPanel';
export type SidebarTab = 'current' | 'last' | 'history';
export function SidebarTabs({active,onSelect}: {active:SidebarTab;onSelect:(tab:SidebarTab)=>void}) {
  return <div role="tablist" aria-label="Game details" className="mb-3 flex gap-1 rounded-lg bg-slate-950/60 p-1">
    {(['current','last','history'] as const).map(tab=><button key={tab} id={`sidebar-tab-${tab}`} role="tab" aria-selected={active===tab} tabIndex={active===tab?0:-1} aria-controls={`sidebar-panel-${tab}`}
      onClick={()=>onSelect(tab)} onKeyDown={event=>{
        const tabs:SidebarTab[]=['current','last','history'];
        const index=tabs.indexOf(tab);
        const next=event.key==='ArrowRight'?tabs[(index+1)%3]:event.key==='ArrowLeft'?tabs[(index+2)%3]:event.key==='Home'?'current':event.key==='End'?'history':null;
        if(next){event.preventDefault();onSelect(next);event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#sidebar-tab-${next}`)?.focus();}
      }} className={`flex-1 rounded-md px-2 py-2 text-xs font-medium ${active===tab?'bg-slate-700 text-white':'text-slate-400 hover:text-white'}`}>
      {tab==='current'?'Current Hand':tab==='last'?'Last Hand':'History'}
    </button>)}
  </div>;
}
export function GameSidebar({children,revealResult}: {children:ReactNode;revealResult:boolean}) {
  const {currentHandId,phase,tableId,gameId}=useGame();
  const [tab,setTab]=useState<SidebarTab>('current');
  useEffect(()=>{setTab('current');},[currentHandId]);
  useEffect(()=>{if(revealResult && (phase==='scoring'||phase==='finished'))setTab('current');},[revealResult,phase]);
  return <>
    <SidebarTabs active={tab} onSelect={setTab} />
    <div role="tabpanel" id={`sidebar-panel-${tab}`} aria-labelledby={`sidebar-tab-${tab}`}>
      {tab==='current'?<><ScorePanel view="current" revealResult={revealResult} />{children}</>:tab==='last'?<LastHandPanel />:<>
        <ScorePanel view="history" />
        <button onClick={()=>openHistoryWindow(tableId??undefined,gameId??undefined)} className="mt-3 w-full rounded-lg bg-slate-700 px-3 py-2 text-sm text-white">Open full board history</button>
      </>}
    </div>
  </>;
}
