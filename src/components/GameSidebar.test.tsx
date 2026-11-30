import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
vi.mock('@/context/GameContext',()=>({useGame:()=>({currentHandId:'hand',phase:'playing',tableId:'table',gameId:'game'})}));
vi.mock('./ScorePanel',()=>({ScorePanel:({view}:{view:string})=><p>Score view: {view}</p>}));
vi.mock('./LastHandPanel',()=>({LastHandPanel:()=> <p>Previous result</p>}));
import { GameSidebar, SidebarTabs } from './GameSidebar';
it('defaults to current hand and keeps last hand and history behind their tabs',()=>{
  const html=renderToStaticMarkup(<GameSidebar revealResult><p>Current auction</p></GameSidebar>);
  expect(html).toContain('role="tablist"');expect(html).toContain('aria-labelledby="sidebar-tab-current"');
  expect(html).toContain('Current auction');expect(html).toContain('Score view: current');expect(html).not.toContain('Previous result');
});
it('labels tabs and their selected state for keyboard and assistive technology',()=>{
  const html=renderToStaticMarkup(<SidebarTabs active="history" onSelect={()=>{}} />);
  expect(html).toContain('id="sidebar-tab-history" role="tab" aria-selected="true" tabindex="0"');
  expect(html).toContain('Current Hand');expect(html).toContain('Last Hand');expect(html).toContain('History');
});
